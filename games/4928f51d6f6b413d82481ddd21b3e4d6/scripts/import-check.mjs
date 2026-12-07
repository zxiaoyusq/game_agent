import {copyFile,readFile,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {chromium} from '../.game-agent/browser/node_modules/playwright/index.mjs';
const {makeZip}=await import('./pack.mjs');
const pack=JSON.parse(await readFile('evidence/package.json','utf8'));
for(const path of Object.keys(pack.play.files))assert.deepEqual(await readFile(`.game-agent/build/${path}`),await readFile(`evidence/extracted-play/${path}`),path);
const {runV9}=await import('./v9-browser.mjs');
const short='evidence/v9-short.json';
const root='.game-agent/build',archive='evidence/extracted-play';
const failures=[];
const {runOpening}=await import('../tools/opening-browser.mjs');
const {openingBaseline}=await import('../tools/opening-baseline.mjs');
try{await runOpening(chromium,{root:await openingBaseline(archive),baseline:true});}
catch(error){failures.push(error);console.error(error);}
try{await runOpening(chromium,{root:archive});}
catch(error){failures.push(error);console.error(error);}
try{const {runSea}=await import('../tools/sea-recheck.mjs');await runSea(chromium,{root:archive,full:process.env.FULL_MATCH_REGRESSION==='1'});}
catch(error){failures.push(error);console.error(error);}
try{await runV9(chromium,{root,archive,out:short,phase:'short'});}
catch(error){failures.push(error);console.error(error);}
finally{await copyFile(short,'evidence/import-browser.json');}
if(process.env.FULL_MATCH_REGRESSION==='1'){
 try{await runV9(chromium,{root,archive,out:'evidence/v9-full.json',phase:'full'});}
 catch(error){failures.push(error);}
}
if(failures.length)throw new AggregateError(failures,'Chroma Current Chromium regression failed');
const reports=['opening-before','opening','breakwater'].map(dir=>`evidence/${dir}/report.json`);
const [before,after]=await Promise.all(reports.slice(0,2).map(async path=>JSON.parse(await readFile(path,'utf8'))));
const paths=[...reports,'evidence/opening-before/provenance.json','evidence/import-browser.json','evidence/package.json','evidence/build.json',
 ...[...before.cases,...after.cases].flatMap(c=>Object.entries(c.shots).filter(([name])=>/^(07|08|09|10|11|13|14|stall)/.test(name)).map(([,shot])=>shot.path))];
const evidence=await makeZip('releases/chroma-current-opening-evidence.zip',paths.sort());
const artifacts=[pack.play,pack.source,evidence];
await writeFile('releases/SHA256SUMS',artifacts.map(a=>`${a.sha256}  ${a.path.split('/').at(-1)}`).join('\n')+'\n');
await writeFile('releases/manifest.json',JSON.stringify({artifacts},null,2)+'\n');
console.log(JSON.stringify({artifacts:artifacts.map(({path,bytes,sha256})=>({path,bytes,sha256})),baseline:before.cases.map(c=>c.stalled),fixed:after.cases.map(c=>({width:c.width,approach:c.approach,receivers:c.receiver.map(e=>e.tick),controls:c.layout}))}));
