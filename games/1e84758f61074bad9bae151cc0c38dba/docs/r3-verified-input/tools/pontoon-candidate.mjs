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
import {runR3} from './r3-browser.mjs';
import {duelRecoveryCheck} from './duel-recovery-check.mjs';

const put=(path,value)=>writeFile(path,JSON.stringify(value,null,2)+'\n');
const read=async path=>JSON.parse(await readFile(path,'utf8'));
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
async function walk(dir){
 const entries=await readdir(dir,{withFileTypes:true});
 return (await Promise.all(entries.map(e=>e.isDirectory()?walk(`${dir}/${e.name}`):`${dir}/${e.name}`))).flat().sort();
}
export async function runCandidate(chromium){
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
 const report={status:'running',statusBySuite:status,node:build.node,offline:{zip:pack.play.path,bytes:pack.play.bytes,expandedBytes:pack.play.expandedBytes,sha256:pack.play.sha256,verifiedEntries:list.length,compared:[root,archive,'dist']},publishing:false,unverified:['physical low-end device','AHA host']};
 const rollup='evidence/pontoon-final.json';
 async function check(name,run){
  try{await run();status[name]='passed';}catch(e){status[name]=e.stack;failures.push(e);console.error(name,e.stack);}
  await put(rollup,report);
 }
 await put(rollup,report);
 await put('releases/manifest.json',{...report,artifacts:[pack.play,pack.source]});
 await writeFile('releases/SHA256SUMS',[pack.play,pack.source].map(a=>`${a.sha256}  ${a.path.split('/').at(-1)}`).join('\n')+'\n');
 await check('r3LobbyAndRealTrio',()=>runR3(chromium,archive));
 await check('duelTouchRecovery',()=>duelRecoveryCheck(chromium,{root:archive,duelGuards:true,quarantineClick:true}));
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
 await check('opening',()=>runOpening(chromium,{root:archive}));
 await check('graphicsAndFocus',()=>pontoonRecovery(chromium,archive));
 await check('breakwaterFull',()=>runSea(chromium,{root:archive,full:true}));
 await check('v9ShortAndFull',()=>runV9(chromium,{root,archive,out:'evidence/v9-all.json',phase:'all'}));
 report.status=failures.length?'failed':'passed';await put(rollup,report);
 const evidencePaths=(await walk('evidence')).filter(p=>!p.startsWith('evidence/extracted-play/')&&!p.startsWith('evidence/pontoon-before-web/')&&!p.startsWith('evidence/maritime-before-web/')&&!/^evidence\/import-(browser\.json|mobile\.png|desktop\.png)$/.test(p)&&/\.(json|png)$/.test(p));
 const evidence=await makeZip('releases/chroma-current-state-evidence.zip',[...evidencePaths,...await walk('workflow')].sort());
 const artifacts=[pack.play,pack.source,evidence];
 await writeFile('releases/SHA256SUMS',artifacts.map(a=>`${a.sha256}  ${a.path.split('/').at(-1)}`).join('\n')+'\n');
 await put('releases/manifest.json',{...report,artifacts});
 console.log(JSON.stringify({...report,artifacts:artifacts.map(({path,bytes,sha256})=>({path,bytes,sha256}))}));
 if(failures.length)throw new AggregateError(failures,'One or more fixed-candidate acceptance suites failed');
}
