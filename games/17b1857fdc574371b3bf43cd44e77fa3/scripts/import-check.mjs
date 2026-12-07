import './r4-check.mjs';
/* R1 comparison and full regressions retained for historical candidate reproduction.
import {chromium} from '../.game-agent/browser/node_modules/playwright/index.mjs';
import {spawnSync} from 'node:child_process';
import {appendFile,readFile,readdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {format} from 'node:util';
import {runR1} from '../tools/r1-browser.mjs';
import {runCandidate} from '../tools/pontoon-candidate.mjs';
import {portraitBaseline} from '../tools/portrait-baseline.mjs';
import {compareLaunch} from '../tools/launch-compare.mjs';

const root='evidence/extracted-play',out='evidence/portrait-compare',failures=[];
const statuses={verifiedPlayArchive:'pending',matchedOpening:'pending',portraitEvidence:'pending',naturalOpening:'pending',importedRegression:'pending',publishing:false};
const put=(path,value)=>writeFile(path,JSON.stringify(value,null,2)+'\n');
const persist=()=>put('evidence/launch-suites.json',statuses);
const logfile='evidence/launch-check.log';
await writeFile(logfile,'');
const test=spawnSync('npm',['test'],{encoding:'utf8'});
await writeFile('evidence/launch-test.log',`npm test evidence replay\nexit=${test.status}\n${test.stdout??''}${test.stderr??''}${test.error??''}`);
statuses.testLogReplay=test.status===0?'passed':'failed';
if(test.status!==0)failures.push(Error('Archived npm test replay failed'));
let pending=Promise.resolve();
const log=console.log,error=console.error;
function record(args){const line=format(...args);pending=pending.then(()=>appendFile(logfile,line+'\n'));}
console.log=(...a)=>{log(...a);record(a);};console.error=(...a)=>{error(...a);record(a);};
async function suite(name,fn){
 statuses[name]='running';await persist();console.log(`${name}: running`);await pending;
 try{await fn();statuses[name]='passed';console.log(`${name}: passed`);}
 catch(e){statuses[name]='failed';failures.push(e);console.error(name,e.stack);}
 finally{await pending;await persist();}
}
let pack;
try{
 await suite('verifiedPlayArchive',async()=>{pack=await import('./pack.mjs');});
 if(statuses.verifiedPlayArchive==='passed'){
  await suite('matchedOpening',async()=>compareLaunch(chromium,await portraitBaseline(root),root,{portraitPass:true}));
  if(statuses.matchedOpening==='passed')await suite('portraitEvidence',async()=>{
   const frames=(await readdir(out)).filter(p=>/-(01-idle|06-hit)\.png$/.test(p)).sort();
   assert.equal(frames.length,12);
   const reportPaths=[`${out}/report.json`,'evidence/portrait-hashes.json','evidence/build.json','evidence/package.json','evidence/launch-test.log'];
   const a=await pack.makeZip('releases/color-war-r1-portrait-evidence.zip',[...reportPaths,...frames.map(p=>`${out}/${p}`)]);
   const {play,source}=JSON.parse(await readFile('evidence/package.json','utf8'));
   const files=[play,source,a].map(({path,bytes,sha256})=>({path,bytes,sha256}));
   await put('releases/color-war-r1-portrait-manifest.json',{publishing:false,entry:'index.html',pngs:frames.length,files});
   console.log(JSON.stringify(files));
  });
  await suite('naturalOpening',()=>runR1(chromium,{root}));
  if(statuses.naturalOpening==='passed')await suite('importedRegression',()=>runCandidate(chromium,{bundleEvidence:false}));
 }
}finally{console.log=log;console.error=error;await pending;await persist();}
if(failures.length)throw new AggregateError(failures,'R1 portrait acceptance failed');
*/
