import fs from 'node:fs';
const rows=JSON.parse(fs.readFileSync('evidence/runtime-memory/scan.json'));
const terms=['characterLoadPromises','loadAllIdleCharacters','maxSpeed','halfFPS','visibilitychange','TextureGCSystem','maxIdle','checkCountMax','class StagePlugin','pool','Pool','revive','stumble','collision','bindKeyDown','swipe','difficulty','price','duration'];
let text='';for(const term of terms){text+='\n### '+term+'\n';for(const r of rows.filter(r=>r.term===term).slice(0,6))text+=`${r.source} char=${r.char_offset} byte=${r.byte_offset}\n${r.snippet}\n`;}
fs.writeFileSync('evidence/runtime-memory/selected.txt',text);
const F=fs.readFileSync('evidence/index.folded.txt','utf8');const classes=[];for(const m of F.matchAll(/class (_0x[0-9a-f]+)/g)){const end=F.indexOf('class ',m.index+6);const s=F.slice(m.index,end<0?undefined:end);const tags=['characterLoadPromises','loadAllIdleCharacters','collision','stumble','revive','difficulty','chunk','pool','halfFPS','maxSpeed','multiplier','price'].filter(t=>s.includes(t));if(tags.length)classes.push({symbol:m[1],start:m.index,end:end<0?F.length:end,tags,length:s.length});}
fs.writeFileSync('evidence/runtime-memory/classes.json',JSON.stringify(classes,null,2));
console.log('切片与类索引已生成');
