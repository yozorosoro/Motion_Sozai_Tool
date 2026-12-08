// Capture selected clip descriptors before switching projects. Never edit the original.
const p=require('premierepro');
function key(row){return JSON.stringify([row.kind,row.track,row.start,row.end,row.name,row.inPoint,row.outPoint]);}
function sameRows(a,b){return a.map(key).sort().join('\n')===b.map(key).sort().join('\n');}
// A video frame is the upper bound, not a blanket permission to accept wrong clips.
// Require one-to-one matches and retain names, track identity and source trim.
function placementDiff(expected,actual,frame){const near=(a,b)=>{const x=Number(a),y=Number(b);return Number.isSafeInteger(x)&&Number.isSafeInteger(y)&&(x===y||(Number.isSafeInteger(frame)&&frame>0&&Math.abs(x-y)<frame));};const match=(a,b)=>a.kind===b.kind&&a.track===b.track&&a.name===b.name&&['start','end','inPoint','outPoint'].every(k=>near(a[k],b[k]));const links=Array(actual.length).fill(-1);function assign(i,seen){for(let j=0;j<actual.length;j++){if(seen.has(j)||!match(expected[i],actual[j]))continue;seen.add(j);if(links[j]<0||assign(links[j],seen)){links[j]=i;return true;}}return false;}for(let i=0;i<expected.length;i++)assign(i,new Set());const matched=new Set(links.filter(i=>i>=0));const compact=({kind,track,name,start,end,inPoint,outPoint})=>({kind,track,name,start,end,inPoint,outPoint});return {missing:expected.filter((_,i)=>!matched.has(i)).map(compact),extra:actual.filter((_,i)=>links[i]<0).map(compact)};}
// Premiere can shift all video or audio tracks together during a native clone.
function relativePlacement(expected,actual,frame){const offsets={};for(const kind of ['V','A']){const a=expected.filter(r=>r.kind===kind),b=actual.filter(r=>r.kind===kind);offsets[kind]=a.length&&b.length?Math.min(...b.map(r=>r.track))-Math.min(...a.map(r=>r.track)):0;}const shifted=expected.map(r=>({...r,track:r.track+(offsets[r.kind]||0)}));return {...placementDiff(shifted,actual,frame),offsets};}
async function frameSize(sequence){const s=await sequence.getFrameSize();const w=Number(s.width),h=Number(s.height);if(!Number.isFinite(w)||!Number.isFinite(h)||w<=0||h<=0)throw Error('シーケンス解像度を取得できません');return {w,h};}
function normalize(rows){if(!rows.length)throw Error('タイムラインでクリップを選択してください');const start=Math.min(...rows.map(x=>x.start));return {start,rows:rows.map(x=>({...x,start:x.start-start,end:x.end-start})),duration:Math.max(...rows.map(x=>x.end))-start};}
async function describe(item,kind,track){const start=Number((await item.getStartTime()).ticks),end=Number((await item.getEndTime()).ticks);if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||end<=start)throw Error('クリップ時間を取得できません');return {kind,track,start,end,name:String(await item.getName()),inPoint:String((await item.getInPoint()).ticks),outPoint:String((await item.getOutPoint()).ticks)};}
async function scan(sequence,selectedOnly=false){const rows=[];for(const kind of ['V','A']){const video=kind==='V',count=await (video?sequence.getVideoTrackCount():sequence.getAudioTrackCount());for(let track=0;track<count;track++){const t=await(video?sequence.getVideoTrack(track):sequence.getAudioTrack(track));if(!t)throw Error('トラック取得失敗');const items=await t.getTrackItems(p.Constants.TrackItemType.CLIP,false);if(!items)throw Error('クリップ取得失敗');for(const item of items){if(selectedOnly&&!await item.getIsSelected())continue;rows.push({item,...await describe(item,kind,track)});}}}return rows;}
async function snapshot(sequence){const rows=await scan(sequence,true);const selection=await sequence.getSelection();const selected=await selection.getTrackItems();if(!rows.length||rows.length!==selected.length)throw Error('選択した映像・音声クリップを確認してください（トランジション等は未対応）');return {guid:sequence.guid.toString(),rows:rows.map(({item,...row})=>row)};}
function transaction(project,callback,label){let ok;project.lockedAccess(()=>{ok=project.executeTransaction(callback,label);});if(!ok)throw Error(label+' に失敗しました');}
function partition(rows,saved){const wanted=new Map();for(const r of saved){const k=key(r);wanted.set(k,(wanted.get(k)||0)+1);}const chosen=[],discard=[];for(const r of rows){const k=key(r);if(wanted.get(k)>0){chosen.push(r);wanted.set(k,wanted.get(k)-1);}else discard.push(r);}if([...wanted.values()].some(n=>n))throw Error('コピー先で選択クリップを特定できません');return {chosen,discard};}
async function build(project,source,saved,log){
 // source belongs exclusively to the temporary imported project (host.capture).
 const rows=await scan(source);const {chosen,discard}=partition(rows,saved.rows);const normalized=normalize(chosen);const size=await frameSize(source);const timebase=String(await source.getTimebase());
 if(typeof source.getCaptionTrackCount==='function'&&await source.getCaptionTrackCount()>0)throw Error('字幕トラックを含むシーケンスの選択保存は未対応です');
 for(const kind of ['V','A']){const video=kind==='V';const count=await(video?source.getVideoTrackCount():source.getAudioTrackCount());for(let i=0;i<count;i++){const t=await(video?source.getVideoTrack(i):source.getAudioTrack(i));const transitions=await t.getTrackItems(p.Constants.TrackItemType.TRANSITION,false);if(!transitions||transitions.length)throw Error('トランジションを含むシーケンスの選択保存は未対応です');}}
 const editor=p.SequenceEditor.getEditor(source);
 for(const kind of ['V','A']){
  const current=await scan(source);const drop=partition(current,chosen).discard.filter(r=>r.kind===kind);
  if(!drop.length)continue;
  await source.clearSelection();const sel=await source.getSelection();
  for(const row of drop)if(!sel.addItem(row.item,true))throw Error('不要クリップの選択に失敗しました');
  if((await sel.getTrackItems()).length!==drop.length)throw Error('削除対象件数の不一致');
  transaction(project,c=>c.addAction(editor.createRemoveItemsAction(sel,false,kind==='V'?p.Constants.MediaType.VIDEO:p.Constants.MediaType.AUDIO,false)),'コピー先の不要クリップ削除');
 }
 await source.clearSelection();const remaining=await scan(source);
 if(!sameRows(remaining,chosen))throw Error('不要クリップ削除後の配置検証に失敗しました');
 if(normalized.start){const delta=p.TickTime.createWithTicks(String(-normalized.start));transaction(project,c=>{for(const r of remaining.sort((a,b)=>a.start-b.start))c.addAction(r.item.createMoveAction(delta));},'コピー先の開始位置調整');}
 const actual=await scan(source);const diff=placementDiff(normalized.rows,actual,Number(timebase));
 if(diff.missing.length||diff.extra.length){log('配置差分: '+JSON.stringify(diff));throw Error('開始位置調整後の配置検証に失敗しました');}
 const after=await frameSize(source);if(after.w!==size.w||after.h!==size.h||String(await source.getTimebase())!==timebase)throw Error('元のシーケンス設定を維持できません');
 log('選択保存: 元シーケンスの描画設定を保持 / '+size.w+'x'+size.h+' / '+chosen.length+'件 / 不要クリップ削除 '+discard.length+'件');
 return source;
}
module.exports={snapshot,build,normalize,sameRows,placementDiff,relativePlacement,partition};
