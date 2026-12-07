import fs from 'node:fs';import crypto from 'node:crypto';
const dir='evidence/r3';fs.mkdirSync(dir,{recursive:true});const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
function walk(p){return fs.readdirSync(p).sort().flatMap(n=>{const f=p+'/'+n;return fs.statSync(f).isDirectory()?walk(f):[f];});}
const prior=[...fs.readdirSync('.').filter(f=>fs.statSync(f).isFile()),...walk('evidence/runtime-memory'),...walk('reference-inputs'),...walk('releases')];
if(!fs.existsSync(dir+'/baseline.json'))fs.writeFileSync(dir+'/baseline.json',JSON.stringify(Object.fromEntries(prior.map(f=>[f,sha(fs.readFileSync(f))])),null,2));
const D=fs.readFileSync('reference-inputs/js/dependencies.bundle.js','utf8'),S=fs.readFileSync('evidence/index.static-decoded.txt','utf8');
const terms=['class Mission','class Award','class Tutorial','class Random','chance','weighted','paidRevivals','revive','setStat','addStat','purchase','buy(','localStorage','getLanguage','language','locale','fallback','checkpoint','JSON["parse"]','getMissionMultiplier'];
const result={};for(const [label,text]of [['D',D],['S',S]]){result[label]={};for(const term of terms){const hits=[];let p=-1;while((p=text.indexOf(term,p+1))>=0){hits.push({char:p,byte:Buffer.byteLength(text.slice(0,p)),snippet:text.slice(Math.max(0,p-250),p+650)});}result[label][term]=hits;}}
fs.writeFileSync(dir+'/probes.json',JSON.stringify(result,null,2));
console.log(JSON.stringify(Object.fromEntries(Object.entries(result).map(([l,v])=>[l,Object.fromEntries(Object.entries(v).map(([t,h])=>[t,{count:h.length,positions:h.slice(0,35).map(x=>x.char)}]))])),null,2));
// 检查现有环境，不安装、不执行游戏脚本。
try{await import('playwright');fs.writeFileSync(dir+'/runtime-capability.json',JSON.stringify({attempt:1,playwright:'available',chromium:'not_launched',scope:'仅能力探测'}));}catch(e){fs.writeFileSync(dir+'/runtime-capability.json',JSON.stringify({attempt:1,playwright:e.code,chromium:'not_launched',reason:'原型分析阶段prepare_web_runtime仅允许代码/测试阶段；无浏览器执行通道'},null,2));}
