import fs from 'node:fs';
const d=fs.readFileSync('reference-inputs/js/dependencies.bundle.js','utf8'),i=fs.readFileSync('evidence/index.folded.txt','utf8'),p=fs.readFileSync('reference-inputs/poki-sdk-core-v2.234.2.js','utf8');
const terms={dependencies:['extra','attempt','Attempts','ResourcePlugin','class Resources','class Sound','loadGroup(','onloaderror','Qi='],index:['toGame','runFromIntro','runWithIntro','keyDown','onKeyDown','state"]!==','ArrowLeft','swipe','async["loadGroup"]','class _0x1b19e9'],core:['initialized','INITIALIZED','initResolve','initReject','init:function','init(){','init =','init:', 'initializeSDK']};
let out=[];for(const[file,s]of [['dependencies',d],['index',i],['core',p]])for(const term of terms[file]){let pos=-1,c=0;while((pos=s.indexOf(term,pos+1))>=0&&c++<12){if(file==='index'&&pos<100000)continue;out.push({file,term,char_offset:pos,snippet:s.slice(Math.max(0,pos-100),pos+1600)});}}
fs.writeFileSync('evidence/owners.json',JSON.stringify(out,null,2));
fs.writeFileSync('evidence/low-level-loader.txt',d.slice(502000,503500));console.log('资源与输入 owner 定位完成');
