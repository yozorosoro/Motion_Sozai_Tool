// Persistent folder permissions. No arbitrary path strings or recursive deletion.
const {storage}=require('uxp');const fs=storage.localFileSystem;const binary=storage.formats.binary;
const roles={library:'ライブラリ',media:'共通メディア',preview:'プレビューキャッシュ',temp:'一時ファイル',backup:'バックアップ',export:'書き出し',logs:'ログ'};
let data,config={tokens:{},fps:30,list:false},resolved={},invalid={};
async function init(){data=await fs.getDataFolder();const e=(await data.getEntries()).find(x=>x.name==='storage-settings.json');if(e){const c=JSON.parse(await e.read());config={tokens:c.tokens||{},fps:[6,15,24,30].includes(c.fps)?c.fps:30,list:c.list===true};}for(const k of Object.keys(roles)){if(config.tokens[k]){try{resolved[k]=await fs.getEntryForPersistentToken(config.tokens[k]);if(!resolved[k].isFolder)throw Error('not folder');}catch(e){invalid[k]=String(e);delete resolved[k];}}}}
async function persist(){await (await data.createFile('storage-settings.json',{overwrite:true})).write(JSON.stringify(config));}
async function child(parent,name){const e=(await parent.getEntries()).find(x=>x.name===name);if(e){if(!e.isFolder)throw Error(name+' はフォルダではありません');return e;}return parent.createFolder(name);}
async function get(k){if(invalid[k])throw Error(roles[k]+' のアクセス権が無効です。設定で再指定してください: '+invalid[k]);if(resolved[k])return child(resolved[k],'MotionSozai_'+k);if(k==='library')return child(data,'MotionLibrary');if(k==='temp')return child(await fs.getTemporaryFolder(),'MotionSozai_temp');return child(data,'MotionSozai_'+k);}
async function choose(k){const f=await fs.getFolder();if(!f)return false;const t=await fs.createPersistentToken(f);const old=config.tokens[k],oldEntry=resolved[k],oldInvalid=invalid[k];delete invalid[k];config.tokens[k]=t;resolved[k]=f;try{await get(k);await persist();}catch(e){if(old)config.tokens[k]=old;else delete config.tokens[k];resolved[k]=oldEntry;if(oldInvalid)invalid[k]=oldInvalid;throw e;}return true;}
async function reset(k){delete config.tokens[k];delete resolved[k];delete invalid[k];await persist();}
async function setFps(v){if(![6,15,24,30].includes(v))throw Error('FPS');config.fps=v;await persist();}
async function writeUnique(folder,name,bytes,format){let n=name;const names=new Set((await folder.getEntries()).map(e=>e.name.toLowerCase()));let i=1;while(names.has(n.toLowerCase())){const pos=name.lastIndexOf('.');n=pos>0?name.slice(0,pos)+'_'+i+name.slice(pos):name+'_'+i;i++;}const f=await folder.createFile(n,{overwrite:false});await f.write(bytes,format?{format}:{});return f;}
async function clearPreview(){const folder=await get('preview');let count=0;for(const e of await folder.getEntries()){if(!e.isFile||!/^mscache_[a-z0-9_]+_preview_\d{2,3}\.png$/.test(e.name))continue;await e.delete();count++;}return count;}
async function setList(v){config.list=!!v;await persist();}
module.exports={setList,list:()=>config.list,roles,init,get,choose,reset,child,setFps,writeUnique,clearPreview,configured:k=>!!config.tokens[k],fps:()=>config.fps};
