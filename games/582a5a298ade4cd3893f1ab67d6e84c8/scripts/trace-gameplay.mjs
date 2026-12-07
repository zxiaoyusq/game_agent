import fs from 'node:fs';
const F=fs.readFileSync('evidence/index.folded.txt','utf8'),S=fs.readFileSync('evidence/index.static-decoded.txt','utf8'),D=fs.readFileSync('reference-inputs/js/dependencies.bundle.js','utf8');
const terms=['queueChunk','removeChunk','removeObstacles','speed','stumble','collide','collision','jump','roll','bindKeyDown','swipe','pool','getAvailableCharactersIds','useHalfFPS','disableGarbageCollection'];
let rows=[];for(const [src,s]of [['F',F],['S',S]])for(const term of terms){let p=-1;while((p=s.indexOf(term,p+1))>=0){if(p<430000&& !['getAvailableCharactersIds','useHalfFPS','disableGarbageCollection'].includes(term))continue;rows.push({source:src,term,char_offset:p,snippet:s.slice(Math.max(0,p-60),p+850)});}}
fs.writeFileSync('evidence/runtime-memory/gameplay-all-hits.json',JSON.stringify(rows,null,2));let text='';for(const term of terms){const hits=rows.filter(r=>r.source==='S'&&r.term===term);text+='\n## '+term+' '+hits.length+'\n';for(const r of hits.slice(-7))text+=`S ${r.char_offset}\n${r.snippet}\n`;}
fs.writeFileSync('evidence/runtime-memory/gameplay-tail.txt',text);
console.log(JSON.stringify({F_length:F.length,S_length:S.length,counts:Object.fromEntries(terms.map(t=>[t,rows.filter(r=>r.source==='S'&&r.term===t).length]))}));
