import {chromium} from '../.game-agent/browser/node_modules/playwright/index.mjs';
import {spawnSync} from 'node:child_process';
import {readdir,writeFile} from 'node:fs/promises';
import {format} from 'node:util';
import {runR1} from '../tools/r1-browser.mjs';
import {runCandidate} from '../tools/pontoon-candidate.mjs';
import {launchBaseline} from '../tools/launch-baseline.mjs';
import {compareLaunch} from '../tools/launch-compare.mjs';

const root='evidence/extracted-play',statuses={},lines=[],failures=[];
const test=spawnSync(process.execPath,['--test',...(await readdir('tests')).filter(s=>s.endsWith('.test.mjs')).sort().map(s=>`tests/${s}`)],{encoding:'utf8'});
await writeFile('evidence/launch-test.log',`Equivalent original npm test command: node --test tests/*.test.mjs\nexit=${test.status}\n${test.stdout??''}${test.stderr??''}${test.error??''}`);
if(test.status!==0)failures.push(Error('Archived test rerun failed'));
const log=console.log,error=console.error;
console.log=(...a)=>{lines.push(format(...a));log(...a);};console.error=(...a)=>{lines.push(format(...a));error(...a);};
async function suite(name,fn){
 try{await fn();statuses[name]='passed';console.log(`${name}: passed`);}
 catch(e){statuses[name]='failed';failures.push(e);console.error(name,e.stack);}
}
try{
 await suite('verifiedPlayArchive',()=>import('./pack.mjs'));
 if(statuses.verifiedPlayArchive==='passed'){
  await suite('matchedOpening',async()=>compareLaunch(chromium,await launchBaseline(root),root));
  await suite('naturalOpening',()=>runR1(chromium,{root}));
  if(statuses.naturalOpening==='passed')await suite('importedRegression',()=>runCandidate(chromium,{bundleEvidence:false}));
 }
}finally{
 console.log=log;console.error=error;
 const suites={...statuses,testLogReplay:test.status===0?'passed':'failed',publishing:false};
 await writeFile('evidence/launch-suites.json',JSON.stringify(suites,null,2)+'\n');
 await writeFile('evidence/launch-check.log',lines.join('\n')+'\n');
 if(!failures.length)await (await import('../tools/launch-deliver.mjs')).deliverLaunch(suites);
}
if(failures.length)throw new AggregateError(failures,'R1 launch acceptance failed');
