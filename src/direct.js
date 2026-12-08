// Direct insertion: use native TrackItem clones, never ripple existing clips.
const p = require('premierepro');
function planTracks(source, dest, start, end, kind) {
  if (!source.length) return {offset: 0, created: 0};
  const first = source[0].index;
  const span = source[source.length - 1].index - first + 1;
  const overlaps = t => t.start < end && t.end > start;
  let floor = 0;
  for (const track of dest) if (track.uncertain || track.items.some(overlaps)) floor = track.index + 1;
  for (let base = floor; base + span <= dest.length; base++) {
    if (dest.slice(base, base + span).every(t => !t.locked && !t.items.some(overlaps))) return {offset: base - first, created: 0};
  }
  // Fallback: place the asset above/below the current stack. Premiere may auto-create
  // missing destination tracks when the clone target index exceeds the current count.
  const base = Math.max(floor, dest.length);
  const missing = Math.max(0, base + span - dest.length);
  return {offset: base - first, created: missing};
}
async function scan(seq, kind, source) {
  const video = kind === 'V';
  const count = await (video ? seq.getVideoTrackCount() : seq.getAudioTrackCount());
  const result = [];
  for (let index = 0; index < count; index++) {
    const track = await (video ? seq.getVideoTrack(index) : seq.getAudioTrack(index));
    const items = [];
    let uncertain = !track;
    if (!track) { if (source) throw Error('素材トラック取得失敗'); result.push({index,items,locked:true,uncertain:true}); continue; }
    const locked = typeof track.isLocked === 'function' ? await track.isLocked() : false;
    for (const type of [1,2]) {
      const list = await track.getTrackItems(type,false);
      if (!list) { if(source) throw Error('素材クリップ一覧取得失敗'); uncertain=true; continue; }
      if (source && type === 2 && list.length) throw Error('トランジションを含む素材は直接挿入未対応です。ネスト挿入を使用してください');
      for (const item of list) {
        let start,end;
        try { if (!item) throw Error('null track item'); start=Number((await item.getStartTime()).ticks);end=Number((await item.getEndTime()).ticks); } catch(e) { if(source) throw Error('素材クリップの時間取得失敗: '+e);uncertain=true;continue; }
        if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || end <= start) {if(source)throw Error('クリップの時間情報が不正です');uncertain=true;continue;}
        items.push({item,start,end});
      }
    }
    if (!source || items.length) result.push({index,items,locked:locked||uncertain,uncertain});
  }
  return result;
}
async function insert(project, destination, source, position, log) {
  if (String(await destination.getTimebase()) !== String(await source.getTimebase())) throw Error('フレームレートが異なるため直接挿入を中止しました。ネスト挿入を使用してください');
  const v = await scan(source,'V',true), a = await scan(source,'A',true);
  const all = v.concat(a).flatMap(t=>t.items);
  if (!all.length) throw Error('素材シーケンスにクリップがありません');
  const pos = Number(position.ticks);
  const end = pos + Math.max(...all.map(x=>x.end));
  if (!Number.isSafeInteger(pos) || pos < 0 || !Number.isSafeInteger(end) || all.some(x=>x.start<0)) throw Error('挿入時間が不正です');
  const dv = await scan(destination,'V',false), da = await scan(destination,'A',false);
  const videoPlan = planTracks(v,dv,pos,end,'映像'), audioPlan = planTracks(a,da,pos,end,'音声');
  const vo = videoPlan.offset, ao = audioPlan.offset;
  const editor = p.SequenceEditor.getEditor(destination);
  const delta = p.TickTime.createWithTicks(String(pos));
  let note = '直接挿入: '+all.length+'クリップ / 映像offset='+vo+' / 音声offset='+ao;
  if (videoPlan.created || audioPlan.created) note += ' / 自動追加トラック 映像+'+videoPlan.created+' 音声+'+audioPlan.created;
  log(note);
  const transact = () => project.executeTransaction(compound=>{
    for (const track of v) for (const x of track.items) compound.addAction(editor.createCloneTrackItemAction(x.item,delta,vo,ao,false,false));
    for (const track of a) for (const x of track.items) compound.addAction(editor.createCloneTrackItemAction(x.item,delta,vo,ao,false,false));
  },'Motion Sozai: direct insert');
  let ok;
  if (typeof project.lockedAccess === 'function') { project.lockedAccess(()=>{ok=transact();}); } else {ok=transact();}
  if (!ok) throw Error('直接挿入トランザクション失敗。読み込んだ素材シーケンスはプロジェクトに残っています');
  // Read back expected ranges; do not silently fall back or retry writes.
  const av = await scan(destination,'V',false), aa = await scan(destination,'A',false);
  for (const [src,dst,off] of [[v,av,vo],[a,aa,ao]]) for (const t of src) for (const x of t.items) {
    const d=dst[t.index+off];
    if (!d || !d.items.some(y=>y.start===x.start+pos && y.end===x.end+pos)) throw Error('挿入後の位置確認に失敗しました。タイムラインを確認し、必要ならCtrl+Zしてください');
  }
  log('直接挿入完了: '+all.length+'クリップ（位置・尺確認済み）');
}
module.exports={insert,planTracks};
