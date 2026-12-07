import fs from 'node:fs';
const d=fs.readFileSync('reference-inputs/js/dependencies.bundle.js','utf8'),i=fs.readFileSync('evidence/index.folded.txt','utf8'),p=fs.readFileSync('reference-inputs/poki-sdk-core-v2.234.2.js','utf8');
const chunks=[['sound-wrapper',i,i.indexOf('class _0x1b19e9'),9000],['input-controls',i,i.indexOf('class _0x618007'),11000],['resource-plugin',d,1193900,2300],['core-init',p,178700,7200],['main-entry',i,103400,1600]];
const loc=[];for(const[name,s,start,length]of chunks){if(start<0)continue;fs.writeFileSync('evidence/'+name+'.txt',s.slice(start,start+length));loc.push({name,file:s===d?'reference-inputs/js/dependencies.bundle.js':s===p?'reference-inputs/poki-sdk-core-v2.234.2.js':'evidence/index.folded.txt',char_offset:start,length});}
fs.writeFileSync('evidence/targeted-locations.json',JSON.stringify(loc,null,2));console.log('精确补充切片完成');
