import fs from 'node:fs';
const raw=fs.readFileSync('reference-inputs/js/index.js','utf8');
const end=raw.indexOf('];const a0_0x4ca5');
const literals=raw.slice(raw.indexOf('[')+1,end).match(/'(?:\\.|[^'\\])*'/g);
function stringValue(s){return s.slice(1,-1).replace(/\\x([0-9a-f]{2})|\\u([0-9a-f]{4})|\\([\\'"nrt])/gi,(_,a,b,c)=>a||b?String.fromCharCode(parseInt(a||b,16)):({n:'\n',r:'\r',t:'\t'}[c]??c));}
const table=literals.map(stringValue);const n=h=>parseInt(table[h-0xb6]);let rotations=0;
for(;rotations<table.length;rotations++){
 const v=-n(0x182d)*n(0x11e8)+n(0xe85)*-n(0x163a)+-n(0x103e)*-n(0x111)+-n(0x13be)*n(0x18f0)+n(0x327)+-n(0x10fc)*n(0xd40)+-n(0x745)*-n(0x1430);
 if(v===0x355b6)break;table.push(table.shift());
}
if(rotations===table.length)throw Error('字符串表校验未匹配');
const aliases=new Set(['a0_0x4ca5']);let changed=true;
while(changed){changed=false;for(const m of raw.matchAll(/(_0x[0-9a-f]+)=(a0_0x4ca5|_0x[0-9a-f]+)/g))if(aliases.has(m[2])&&!aliases.has(m[1])){aliases.add(m[1]);changed=true;}}
const maps=[];const decoded=raw.replace(/(a0_0x4ca5|_0x[0-9a-f]+)\((0x[0-9a-f]+)\)/g,(m,a,h,p)=>{if(!aliases.has(a))return m;const value=table[parseInt(h)-0xb6];if(value===undefined)return m;maps.push({original_char:p,call:m,value});return JSON.stringify(value);});
fs.writeFileSync('evidence/index.static-decoded.txt',decoded);
fs.writeFileSync('evidence/string-map.json',JSON.stringify({method:'仅解析字面量与复写整数轮转公式；未执行包内脚本',rotations,aliases:[...aliases],maps},null,2));
console.log('静态解码完成',rotations,'轮转',maps.length,'替换');
const terms=['loadProgressive','useWorkers','loadGroups','characterLoadPromises','gameLoadingFinished','fetch(','RUNNING','loadGroup','loadingMode'];
const hits=[];for(const term of terms){let p=-1,c=0;while((p=decoded.indexOf(term,p+1))>=0&&c++<12)hits.push({term,decoded_char:p,snippet:decoded.slice(Math.max(0,p-400),p+2600)});}
fs.writeFileSync('evidence/index.decoded-hits.json',JSON.stringify(hits,null,2));
