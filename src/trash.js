// Only remove known library-owned package/preview files. Keep project and media
// references intact unless the user explicitly requests deletion of local copies.
function validKey(k){return typeof k==='string'&&/^[a-z0-9]+_[a-z0-9]{1,8}$/.test(k);}
function targets(items,keys){const wanted=new Set(keys);return items.filter(x=>x.deleted&&wanted.has(x.key)&&validKey(x.key));}
function removable(name,media){return name==='package.msozai'||/^preview_\d{2,3}\.png$/.test(name)||(media&&(name==='sequence.prproj'||/^media_\d+\.[a-zA-Z0-9_-]+$/.test(name)));}
async function plan(root,items,keys,mediaRoot,includeMedia){const result=[];for(const x of targets(items,keys)){const folder=await root.getEntry(x.key);if(!folder.isFolder||folder.name!==x.key)throw Error('素材フォルダが不正です');const files=(await folder.getEntries()).filter(e=>e.isFile&&removable(e.name,includeMedia));if(includeMedia&&mediaRoot){const other=(await mediaRoot.getEntries()).find(e=>e.isFolder&&e.name===x.key);if(other&&other.nativePath!==folder.nativePath)files.push(...(await other.getEntries()).filter(e=>e.isFile&&/^media_\d+\.[a-zA-Z0-9_-]+$/.test(e.name)));}let bytes=0;for(const f of files){const m=await f.getMetadata();bytes+=Number(m.size)||0;}result.push({key:x.key,files,bytes});}return result;}
module.exports={validKey,targets,removable,plan};
