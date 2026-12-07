import fs from 'node:fs';
import crypto from 'node:crypto';
const sources={F:'evidence/index.folded.txt',D:'reference-inputs/js/dependencies.bundle.js'};
const terms={F:['characterLoadPromises','loadAllIdleCharacters','loadCharacter','unload','destroy','pool','Pool','recycle','chunk','difficulty','speed','maxSpeed','RUNNING','revive','stumble','collision','bindKeyDown','swipe','hoverboard','multiplier','missions','price','duration','devicePixelRatio','resolution','halfFPS','visibilitychange','pause','resume','quality'],D:['class ResourceManager','destroyResource','unload','TextureGCSystem','maxIdle','checkCountMax','dispose','class ObjectPool','_pool','getScene(','Skeleton','boneMatrices','gl.draw','drawElementsInstanced','halfFPS','visibilitychange','devicePixelRatio','resolution','autoSuspend','unload:function','_cache','class StagePlugin']};
const results=[];
for(const [id,file] of Object.entries(sources)){const text=fs.readFileSync(file,'utf8');for(const term of terms[id]){let at=-1,count=0;while((at=text.indexOf(term,at+1))>=0){if(id==='F'&&at<100000)continue;if(count++>=18)continue;results.push({source:id,file,term,char_offset:at,byte_offset:id==='D'?Buffer.byteLength(text.slice(0,at)):null,confidence:id==='D'?'原始源码静态':'派生文本静态，需回查',snippet:text.slice(Math.max(0,at-350),at+1600)});}}}
fs.mkdirSync('evidence/runtime-memory',{recursive:true});
fs.writeFileSync('evidence/runtime-memory/scan.json',JSON.stringify(results,null,2));
fs.writeFileSync('evidence/runtime-memory/scan-summary.json',JSON.stringify(results.map(({snippet,...r})=>r),null,2));
const runtime={attempt:1,node:process.version,chromium:'not_launched',scope:'只探测现有能力，不安装，不执行原包'};
try{const p=await import('playwright');runtime.playwright='available';runtime.executable=p.chromium.executablePath();runtime.executable_exists=fs.existsSync(runtime.executable);}catch(e){runtime.playwright=e.code||String(e);}
fs.writeFileSync('evidence/runtime-memory/runtime-probe.json',JSON.stringify(runtime,null,2));
console.log('静态命中 '+results.length+'；浏览器能力：'+runtime.playwright);
