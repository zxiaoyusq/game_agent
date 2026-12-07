import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {existsSync} from 'node:fs';
import {readFile,readdir,writeFile} from 'node:fs/promises';
import {runOpening} from './opening-browser.mjs';
import {runSea} from './sea-recheck.mjs';
import {runV9} from '../scripts/v9-browser.mjs';
import {pontoonPerf} from './pontoon-perf.mjs';
import {pontoonRecovery} from './pontoon-recovery.mjs';
import {maritimeBaseline} from './maritime-baseline.mjs';

const put=(path,value)=>writeFile(path,JSON.stringify(value,null,2)+'\n');
const read=async path=>JSON.parse(await readFile(path,'utf8'));
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
async function walk(dir){
 const entries=await readdir(dir,{withFileTypes:true});
 return (await Promise.all(entries.map(e=>e.isDirectory()?walk(`${dir}/${e.name}`):`${dir}/${e.name}`))).flat().sort();
}
export async function runCandidate(chromium,{bundleEvidence=true}={}){
 const root='.game-agent/build',archive='evidence/extracted-play',before='evidence/pontoon-before-web';
 const {makeZip}=await import('../scripts/pack.mjs');
 const pack=await read('evidence/package.json'),build=await read('evidence/build.json');
 assert.match(build.node,/^v22\./);assert.equal(build.node,process.version);
 const list=Object.keys(pack.play.files).sort();
 for(const folder of [root,archive,'dist']){
  assert.deepEqual((await walk(folder)).map(p=>p.slice(folder.length+1)),list,folder);
  for(const p of list)assert.equal(sha(await readFile(`${folder}/${p}`)),pack.play.files[p].sha256,`${folder}/${p}`);
 }
 assert.equal(sha(await readFile(pack.play.path)),pack.play.sha256);
 assert.equal(sha(await readFile(pack.source.path)),pack.source.sha256);
 const status={},failures=[];let perfTargets;
 const r1=await read('evidence/r1-after/report.json');assert.equal(r1.status,'passed');status.r1='passed';
 const report={status:'running',statusBySuite:status,node:build.node,offline:{zip:pack.play.path,bytes:pack.play.bytes,expandedBytes:pack.play.expandedBytes,sha256:pack.play.sha256,verifiedEntries:list.length,compared:[root,archive,'dist']},publishing:false,unverified:['physical low-end device','AHA host']};
 const rollup='evidence/r1-regression.json';
 let reportWrite=Promise.resolve();
 async function check(name,run){
  try{await run();status[name]='passed';}catch(e){status[name]=e.stack;failures.push(e);console.error(name,e.stack);}
  reportWrite=reportWrite.then(()=>put(rollup,report));await reportWrite;
 }
 await put(rollup,report);
 await check('matchedPerformance',async()=>{
  const variants=[];
  if(existsSync(before)){
   assert.equal(sha(await readFile(`${before}/sea-view.js`)),'331a9332df37ee3f1cf30cb901801e8b2b2a6ec4f9b200d3fc2120e9b57aac74');
   variants.push(['imported',before]);
   try{variants.push(['pre-maritime',await maritimeBaseline(before)]);}
   catch(error){report.unverified.push(`pre-maritime matched comparison unavailable: ${error.message}`);}
  }else report.unverified.push('comparison against upload: original runtime folder was not supplied');
  variants.splice(variants.length?1:0,0,['candidate',archive]);
  const perf=await pontoonPerf(chromium,variants,'evidence/pontoon-comparison.json');
  perfTargets=perf.cases.filter(c=>c.label==='candidate').map(c=>{
   const prior=perf.cases.find(p=>p.label==='pre-maritime'&&p.viewport[0]===c.viewport[0]);
   return {viewport:c.viewport,candidate:c.interval,preMaritime:prior?.interval,meetsP95:prior?c.interval.p95<=prior.interval.p95:null};
  });
  report.performanceTargets=perfTargets;
 });
 const v9=phase=>runV9(chromium,{root,archive,out:`evidence/v9-${phase}.json`,phase});
 // Keep the natural round clocks and isolate input-sensitive runs: software
 // GL contention can delay trusted touch delivery past a combat window.
 await check('opening',()=>runOpening(chromium,{root:archive}));
 await check('graphicsAndFocus',()=>pontoonRecovery(chromium,archive));
 await check('duelFull',()=>v9('duel'));
 await check('trioFull',()=>v9('normal'));
 // Exact per-tick motion/shot capture is sensitive to contention in software GL.
 await check('breakwaterFull',()=>runSea(chromium,{root:archive,full:true}));
 // Precision waypoints use a single active renderer; heavy software GL load
 // can make the two-tick steering updates arrive several ticks late.
 await check('v9Short',()=>v9('short'));
 report.status=failures.length?'failed':'passed';await put(rollup,report);
 const evidencePaths=(await walk('evidence')).filter(p=>/^evidence\/(?:r1-(?:before|after)\/|opening\/|breakwater\/|pontoon-recovery\/|v9-(?:normal|duel|short)(?:\/|\.json$)|(?:r1-regression|build|package|pontoon-comparison)\.json$)/.test(p)&&/\.(json|png)$/.test(p));
 if(bundleEvidence){
 const evidence=await makeZip('releases/color-war-r1-evidence.zip',[...evidencePaths,'workflow/code.md'].sort());
 const artifacts=[pack.play,pack.source,evidence];
 await writeFile('releases/color-war-r1-SHA256SUMS',artifacts.map(a=>`${a.sha256}  ${a.path.split('/').at(-1)}`).join('\n')+'\n');
 await put('releases/color-war-r1-manifest.json',{...report,artifacts});
 console.log(JSON.stringify({...report,artifacts:artifacts.map(({path,bytes,sha256})=>({path,bytes,sha256}))}));
 }
 if(failures.length)throw new AggregateError(failures,'One or more fixed-candidate acceptance suites failed');
}
