// Cache only exact asset identity and native project/sequence identifiers.
function identity(path,meta){return JSON.stringify([String(path),String(meta.key),String(meta.guid)]);}
function lookup(records,key,sequences,activeGuid){const r=records[key];if(!r||typeof r.guid!=='string'||r.guid===activeGuid)return null;return sequences.find(s=>String(s.guid)===r.guid&&s.name===r.name)||null;}
function importedTarget(sequences,before,meta){const fresh=sequences.filter(s=>!before.has(String(s.guid)));const exact=fresh.filter(s=>String(s.guid)===String(meta.guid));if(exact.length===1)return exact[0];const names=fresh.filter(s=>s.name===meta.sequenceName);return names.length===1?names[0]:null;}
function mediaMatches(a,b){return typeof a==='string'&&typeof b==='string'&&a.replace(/\\/g,'/').toLowerCase()===b.replace(/\\/g,'/').toLowerCase();}
module.exports={identity,lookup,importedTarget,mediaMatches};
