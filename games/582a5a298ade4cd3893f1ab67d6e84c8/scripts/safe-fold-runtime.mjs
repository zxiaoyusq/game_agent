import fs from 'node:fs';
const src=fs.readFileSync('evidence/index.static-decoded.txt','utf8');
function value(t){return t.slice(1,-1).replace(/\\x([0-9a-f]{2})|\\u([0-9a-f]{4})|\\([\s\S])/gi,(_,a,b,c)=>a||b?String.fromCharCode(parseInt(a||b,16)):({n:'\n',r:'\r',t:'\t',b:'\b',f:'\f',v:'\v','0':'\0'}[c]??c));}
const lit=`(?:"(?:\\\\[\\s\\S]|[^"\\\\])*"|'(?:\\\\[\\s\\S]|[^'\\\\])*')`;
let s=src,changes=0;for(let iter=0;iter<40;iter++){let n=0;s=s.replace(new RegExp(`(${lit})\\s*\\+\\s*(${lit})`,'g'),(_,a,b)=>{n++;return JSON.stringify(value(a)+value(b));});s=s.replace(new RegExp(`\\(\\s*(${lit})\\s*\\)`,'g'),(_,a)=>{n++;return a;});changes+=n;if(!n)break;}
fs.writeFileSync('evidence/runtime-memory/index.safe-folded.txt',s);
const jsons=[];const re=new RegExp(`JSON\\s*\\[\\s*["']parse["']\\s*\\]\\s*\\(\\s*(${lit})\\s*\\)`,'g');for(const m of s.matchAll(re)){try{const o=JSON.parse(value(m[1]));jsons.push({char_offset:m.index,data:o});}catch{}}
fs.writeFileSync('evidence/runtime-memory/embedded-configs.json',JSON.stringify(jsons,null,2));
let text='';for(const term of ['queueChunk','removeObstacles','speed','blockSize','useHalfFPS','quality','stumble','collide','swipe','bindKeyDown']){let p=-1,n=0;text+='\n## '+term+'\n';while((p=s.indexOf(term,p+1))>=0&&n<16){if(p<80000)continue;n++;text+=`G char=${p}\n${s.slice(Math.max(0,p-120),p+950)}\n`;}}
fs.writeFileSync('evidence/runtime-memory/safe-hits.txt',text);console.log('安全字面量拼接 '+changes+'次；JSON字面量 '+jsons.length+'；派生字符 '+s.length);
