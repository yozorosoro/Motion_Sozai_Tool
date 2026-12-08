// Workspace widgets, independent of Premiere APIs.
function setup($,onResize){
 document.addEventListener('keydown',e=>{if(e.key==='Escape')closeMenu($);});document.addEventListener('mousedown',e=>{let t=e.target;while(t){if(t===$('contextmenu'))return;t=t.parentNode;}closeMenu($);});
 const side=$('sidebar'),split=$('splitter');let dragging=false,start=0,initial=180;
 function width(v){v=Math.max(112,Math.min(340,Math.round(v),Math.max(112,Math.floor($('workspace').getBoundingClientRect().width*.46))));side.style.width=v+'px';side.style.flexBasis=v+'px';$('splitwidth').value=v;if(onResize)onResize();return v;}
 try{width(Number(localStorage.getItem('ms-sidebar-width'))||180);}catch(e){width(180);}
 function resize(){width(Number($('splitwidth').value)||180);}try{window.addEventListener('resize',resize);}catch(e){}
 function store(v){try{localStorage.setItem('ms-sidebar-width',String(v));}catch(e){}}
 split.addEventListener('mousedown',e=>{dragging=true;start=e.clientX;initial=side.getBoundingClientRect().width;e.preventDefault();});
 document.addEventListener('mousemove',e=>{if(dragging)width(initial+e.clientX-start);});
 document.addEventListener('mouseup',()=>{if(dragging){dragging=false;store(side.getBoundingClientRect().width);}});
 $('splitwidth').addEventListener('input',()=>store(width(Number($('splitwidth').value))));
 $('splitwidth').addEventListener('change',()=>store(width(Number($('splitwidth').value))));
}
function progress($,label,done,total){const known=Number.isFinite(total)&&total>0;const pct=known?Math.min(100,Math.max(0,Math.floor(done/total*100))):null;$('progress').className='';$('progresslabel').textContent=label;$('progressvalue').textContent=known?pct+'%':'計測中…';$('progressfill').style.width=known?pct+'%':'35%';}
function closeMenu($){$('contextmenu').className='hidden';$('contextmenu').innerHTML='';}
function menu($,entries,node,button,event){const m=$('contextmenu');m.innerHTML='';for(const [label,fn] of entries){const row=document.createElement('div');row.className='menuentry'+(label==='削除'?' danger':'');row.textContent=label;row.addEventListener('click',e=>{e.stopPropagation();closeMenu($);fn();});m.appendChild(row);}m.className='';const r=node.getBoundingClientRect();const w=180,h=entries.length*25+12;const viewport=document.documentElement.getBoundingClientRect();m.style.left=Math.max(0,Math.min(event&&event.clientX!=null?event.clientX:r.left,viewport.width-w-5))+'px';m.style.top=Math.max(0,Math.min(event&&event.clientY!=null?event.clientY:r.bottom,viewport.height-h-5))+'px';}
function dropTarget(node,fallback,drop){node.addEventListener('dragover',e=>{e.preventDefault();node.style.backgroundColor='#365e70';});node.addEventListener('dragleave',()=>{node.style.backgroundColor='';});node.addEventListener('drop',e=>{e.preventDefault();node.style.backgroundColor='';let key='';try{key=e.dataTransfer.getData('text/plain');}catch(_){}const keys=fallback()||(key?[key]:[]);if(keys.length)drop(keys);});}
function tree(categories){const roots=[];for(const raw of categories){const parts=String(raw).split(/\s*\/\s*/).filter(Boolean);let list=roots;for(let i=0;i<parts.length;i++){let n=list.find(x=>x.label===parts[i]);if(!n){n={label:parts[i],path:parts.slice(0,i+1).join(' / '),children:[]};list.push(n);}list=n.children;}}return roots;}
function inFolder(value,category){const norm=s=>String(s||'未分類').split(/\s*\/\s*/).filter(Boolean).join(' / ');return !category||norm(value)===norm(category)||norm(value).startsWith(norm(category)+' / ');}
// Move a folder among siblings; preserve entire subtrees and implicit parents.
function reorderFolders(categories,path,delta){
 const roots=tree(categories);let changed=false;
 function visit(nodes){const i=nodes.findIndex(n=>n.path===path);if(i>=0){const j=i+delta;if(j>=0&&j<nodes.length){const tmp=nodes[i];nodes[i]=nodes[j];nodes[j]=tmp;changed=true;}return;}for(const n of nodes)visit(n.children);}
 visit(roots);if(!changed)return null;const result=[];function flatten(nodes){for(const n of nodes){result.push(n.path);flatten(n.children);}}flatten(roots);return result;
}
function reorderByDrop(categories,source,target,after){if(source===target)return null;const roots=tree(categories);let result=null;function visit(nodes){const a=nodes.findIndex(n=>n.path===source),b=nodes.findIndex(n=>n.path===target);if(a>=0&&b>=0){const [item]=nodes.splice(a,1);nodes.splice(nodes.findIndex(n=>n.path===target)+(after?1:0),0,item);result=[];return true;}return nodes.some(n=>visit(n.children));}if(!visit(roots))return null;function flatten(nodes){for(const n of nodes){result.push(n.path);flatten(n.children);}}flatten(roots);return result;}
function beginFolderPointer(event,source,container,categories,commit){
 const path=source.getAttribute('data-folder-path'),startX=event.clientX,startY=event.clientY;let active=false,target=null,next=null;
 const rows=()=>Array.from(container.querySelectorAll('[data-folder-path]'));
 function clear(){for(const row of rows()){row.classList.remove('drop-before');row.classList.remove('drop-after');}}
 function move(e){if(!active&&Math.abs(e.clientY-startY)+Math.abs(e.clientX-startX)<5)return;active=true;clear();next=null;target=null;for(const row of rows()){const r=row.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)continue;const after=e.clientY>=r.top+r.height/2;const order=reorderByDrop(categories,path,row.getAttribute('data-folder-path'),after);if(order){target=row;next=order;row.classList.add(after?'drop-after':'drop-before');}break;}if(e.preventDefault)e.preventDefault();}
 function clean(){document.removeEventListener('mousemove',move);document.removeEventListener('mouseup',up);document.removeEventListener('keydown',key);clear();}
 function up(e){if(active)move(e);const order=next;clean();if(active){if(e.preventDefault)e.preventDefault();if(order)commit(order);}}
 function key(e){if(e.key==='Escape')clean();}
 document.addEventListener('mousemove',move);document.addEventListener('mouseup',up);document.addEventListener('keydown',key);
}
function removeFolder(categories,path){return categories.filter(f=>!inFolder(f,path));}
function folderAt(rows,x,y){for(const row of rows){const r=row.getBoundingClientRect();if(x>=r.left&&x<=r.right&&y>=r.top&&y<=r.bottom)return row;}return null;}
function beginAssetPointer(event,card,container,keys,commit,onStart){const x=event.clientX,y=event.clientY;let active=false,target=null;const rows=()=>Array.from(container.querySelectorAll('[data-folder-path]'));function clear(){for(const r of rows())r.classList.remove('drop-asset');}function move(e){if(!active&&Math.abs(e.clientX-x)+Math.abs(e.clientY-y)<5)return;if(!active){active=true;if(onStart)onStart();card.classList.add('asset-dragging');}clear();target=folderAt(rows(),e.clientX,e.clientY);if(target)target.classList.add('drop-asset');e.preventDefault();}function clean(){document.removeEventListener('mousemove',move);document.removeEventListener('mouseup',up);document.removeEventListener('keydown',key);clear();card.classList.remove('asset-dragging');}function up(e){if(active)move(e);const path=target&&target.getAttribute('data-folder-path');clean();if(active){e.preventDefault();if(path)commit(keys,path);}}function key(e){if(e.key==='Escape')clean();}document.addEventListener('mousemove',move);document.addEventListener('mouseup',up);document.addEventListener('keydown',key);}
function cardColumns(width,size){return size===1?1:Math.max(1,Math.min(size===2?3:2,Math.floor(width/(size===2?118:158))));}
module.exports={cardColumns,removeFolder,folderAt,beginAssetPointer,beginFolderPointer,reorderByDrop,reorderFolders,setup,progress,menu,closeMenu,tree,inFolder,dropTarget};
