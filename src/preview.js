// Actual sequence frames; no browser TextEncoder, video codec or network needed.
const p=require('premierepro');
const {storage}=require('uxp');
const binary=storage.formats.binary;
function previewName(n){return typeof n==='string' && /^preview_[0-9]{2,3}\.png$/.test(n);}
function cleanPath(s){return String(s).replace(/\\/g,'/').replace(/^\/\/\?\//,'');}
async function retryRead(entry,log){let last;for(let i=0;i<24;i++){try{return await entry.read({format:binary});}catch(e){last=e;if(i===0)log('画像読み込み待機: '+e);await new Promise(r=>setTimeout(r,250));}}throw last;}
async function capture(sequence,folder,log,fps=30,tempRoot,progress=()=>{}){
 const duration=(await sequence.getEndTime()).seconds;
 if(!Number.isFinite(duration)||duration<=0)return [];
 const size=await sequence.getFrameSize();
 const w=Number(size.width)||1920,h=Number(size.height)||1080;
 const width=w,height=h; // Render at native sequence size to avoid graphics coordinate rescaling.
 const work=await (tempRoot||await storage.localFileSystem.getTemporaryFolder()).createFolder('preview_'+Date.now()+'_'+Math.random().toString(36).slice(2,8));
 const clean=cleanPath(work.nativePath).replace(/\/$/,'');
 const path=/^[a-z]:\//i.test(clean)?clean.replace(/\//g,'\\'):clean;
 let mode=null;
 log('プレビュー出力先: '+path+' / '+width+'x'+height);
 const count=Math.max(1,Math.min(90,Math.ceil(duration*fps)));
 const files=[];
 for(let i=0;i<count;i++){
  const name='preview_'+String(i).padStart(3,'0')+'.png';
  try{
   const time=await p.TickTime.createWithSeconds(Math.min(duration-0.0001,i/fps));
   const modes=[{path,w:width,h:height},{path:clean+'/',w:width,h:height}];
   const attempts=mode?[mode,...modes.filter(m=>m!==mode)]:modes;
   let entry;
   for(const m of attempts){
    try{
     const ok=await p.Exporter.exportSequenceFrame(sequence,time,name,m.path,m.w,m.h);
     if(i===0||!ok)log('フレーム '+name+' / '+m.w+'x'+m.h+' / result='+ok);
     for(let retry=0;retry<5;retry++){
      entry=(await work.getEntries()).find(e=>e.name===name||e.name===name+'.png');
      if(entry||!ok)break;
      await new Promise(resolve=>setTimeout(resolve,100));
     }
     if(entry){mode=m;break;}
    }catch(e){log('書き出し再試行: '+e);}
   }
   if(!entry)throw Error('書き出しフレームが見つかりません');
   const original=await retryRead(entry,log);
   const bytes=require('./png-preview.js').resize(original,320);
   // Exporter may keep a file handle after reporting success. Cleanup must never block saving.
   try{await entry.delete();}catch(e){log('一時画像削除を延期: '+e);}
   if(bytes.byteLength>2*1024*1024)throw Error('フレーム容量超過');
   await (await folder.createFile(name,{overwrite:true})).write(bytes,{format:binary});
   files.push({name,original:'',bytes});progress('プレビュー生成',i+1,count);
  }catch(e){log('プレビュー '+(i+1)+' / '+count+': '+e);break;}
 }
 {for(const entry of await work.getEntries()){if(entry.isFile&&/^preview_\d{3}\.png(?:\.png)?$/.test(entry.name))try{await entry.delete();}catch(e){log('一時画像削除失敗: '+e);}}try{if(!(await work.getEntries()).length)await work.delete();}catch(e){log('一時フォルダ削除失敗: '+e);}}
 log('プレビュー生成: '+files.length+' フレーム');
 return files;
}
module.exports={capture,previewName};
