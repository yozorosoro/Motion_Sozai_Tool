// Experimental repair for MOGRT streams whose dimensions are transposed.
// Only modify closed, isolated library projects, never the source project.
const pako=require('./pako.js');
function objects(xml,tag){return [...xml.matchAll(new RegExp('<'+tag+'\\s+([^>]*\\bObject(?:ID|UID)="[^"]+"[^>]*)>([\\s\\S]*?)</'+tag+'>','g'))].map(m=>({attrs:m[1],body:m[2],full:m[0],index:m.index}));}
function attr(s,k){return (s.match(new RegExp('\\b'+k+'="([^"]+)"'))||[])[1];}
function val(s,k){return (s.match(new RegExp('<'+k.replace(/\./g,'\\.')+'>([^<]+)</'+k.replace(/\./g,'\\.')+'>'))||[])[1];}
function ref(s,k,a='ObjectRef'){return (s.match(new RegExp('<'+k+'\\s+[^>]*\\b'+a+'="([^"]+)"[^>]*/>'))||[])[1];}
function graph(xml){
 const map=(tag,a='ObjectID')=>new Map(objects(xml,tag).map(x=>[attr(x.attrs,a),x]));
 const subs=map('SubClip'),clips=map('VideoClip'),sources=map('VideoMediaSource'),media=map('Media','ObjectUID'),streams=map('VideoStream');
 const rows=[];
 for(const t of objects(xml,'VideoClipTrackItem')){
  const sub=subs.get(ref(t.body,'SubClip')),clip=sub&&clips.get(ref(sub.body,'Clip')),source=clip&&sources.get(ref(clip.body,'Source')),m=source&&media.get(ref(source.body,'Media','ObjectURef')),id=m&&ref(m.body,'VideoStream'),stream=streams.get(id);
  if(!stream)continue;
  const license=val(t.body,'BE.Mogrt.LicenseID'),identifier=val(t.body,'BE.RushInspectorPanel.MogrtIdentifier');
  rows.push({id,stream,rect:val(t.body,'FrameRect'),actual:val(stream.body,'FrameRect'),key:license&&identifier?license+'|'+identifier:null,graphic:val(m.body,'FilePath')==='1196574294'&&val(m.body,'ActualMediaFilePath')==='1196574294'&&val(stream.body,'CodecType')==='1431194446'&&val(stream.body,'IsContinuousTime')==='true'});
 }
 return rows;
}
function repair(original,copy){
 const evidence=new Set(graph(original).filter(x=>x.graphic&&x.key&&x.rect===x.actual).map(x=>x.key+'|'+x.rect));
 const rows=graph(copy),groups=new Map();
 for(const r of rows){if(!groups.has(r.id))groups.set(r.id,[]);groups.get(r.id).push(r);}
 const edits=[];
 for(const group of groups.values()){
  const r=group[0],m=/^0,0,(\d+),(\d+)$/.exec(r.rect||'');
  if(!m||m[1]===m[2]||r.actual!=='0,0,'+m[2]+','+m[1])continue;
  if(!group.every(x=>x.graphic&&x.key&&x.rect===r.rect&&evidence.has(x.key+'|'+x.rect)))continue;
  const old='<FrameRect>'+r.actual+'</FrameRect>',next='<FrameRect>'+r.rect+'</FrameRect>';
  if(r.stream.full.split(old).length!==2)continue;
  edits.push({index:r.stream.index,old:r.stream.full,next:r.stream.full.replace(old,next)});
 }
 let xml=copy;for(const e of edits.sort((a,b)=>b.index-a.index))xml=xml.slice(0,e.index)+e.next+xml.slice(e.index+e.old.length);
 return {xml,count:edits.length};
}
function decode(bytes){return pako.ungzip(new Uint8Array(bytes),{to:'string'});}
function fix(original,copy){const result=repair(decode(original),decode(copy));if(!result.count)return {bytes:copy,count:0};const packed=pako.gzip(result.xml);if(decode(packed)!==result.xml)throw Error('修復後の圧縮検証失敗');return {bytes:packed.buffer.slice(packed.byteOffset,packed.byteOffset+packed.byteLength),count:result.count};}
module.exports={graph,repair,fix};
