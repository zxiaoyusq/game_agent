import {readFile,writeFile,mkdir} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {maritimeBaseline} from './maritime-baseline.mjs';
import {runOpening} from './opening-browser.mjs';
import {runSea} from './sea-recheck.mjs';
import {runV9} from '../scripts/v9-browser.mjs';

const json=async path=>JSON.parse(await readFile(path,'utf8'));
const put=(path,value)=>writeFile(path,JSON.stringify(value,null,2)+'\n');
export async function runMaritimeCheck(chromium){
 const {makeZip}=await import('../scripts/pack.mjs');
 const root='.game-agent/build',archive='evidence/extracted-play';
 const pack=await json('evidence/package.json');
 for(const path of Object.keys(pack.play.files))assert.deepEqual(await readFile(`${root}/${path}`),await readFile(`${archive}/${path}`),path);
 const original=await maritimeBaseline(archive);
 const failures=[],status={};
 async function check(name,fn){try{await fn();status[name]='passed';}catch(e){failures.push(e);status[name]=e.stack;console.error(name,e);}}
 const short='evidence/v9-short.json';
 await check('openingOriginal',()=>runOpening(chromium,{root:original,comparison:true}));
 await check('openingCandidate',()=>runOpening(chromium,{root:archive}));
 await check('matchOriginal',()=>runSea(chromium,{root:original,full:false,out:'evidence/breakwater-before-maritime'}));
 await check('matchCandidate',()=>runSea(chromium,{root:archive,full:process.env.FULL_MATCH_REGRESSION==='1'}));
 await check('v9Short',()=>runV9(chromium,{root,archive,out:short,phase:'short'}));
 if(process.env.FULL_MATCH_REGRESSION==='1')await check('v9Full',()=>runV9(chromium,{root,archive,out:'evidence/v9-full.json',phase:'full'}));
 await put('evidence/import-browser.json',{status:failures.length?'failed':'passed',statusBySuite:status,offlineBytes:pack.play.bytes,short});
 if(failures.length)throw new AggregateError(failures,'Chroma Current Chromium regression failed');
 const reports=['maritime-before','opening','breakwater-before-maritime','breakwater'].map(dir=>`evidence/${dir}/report.json`);
 const [before,after,seaBefore,seaAfter]=await Promise.all(reports.map(json));
 assert.equal(before.browser,after.browser);assert.equal(before.browser,seaAfter.browser);assert.equal(seaBefore.browser,seaAfter.browser);
 const extract=c=>({width:c.width,height:c.height,controls:c.layout,approach:c.approach,receiver:c.receiver,firstTiming:c.firstTiming,shownProgress:c.progressSample,firstBody:c.shots['01-first'].pixels.bbox,edgeBody:c.shots['05-edge'].pixels.bbox,shots:Object.fromEntries(Object.entries(c.shots).map(([key,{path,state}])=>[key,{path,stage:state.stage,camera:state.camera,coordinates:state.units?.map(u=>[u.x,u.z]),tick:state.tick,charge:state.beacon?.charge,calls:state.render?.calls}]))});
 const trimSea=r=>r.cases.map(c=>({viewport:c.viewport,timing:c.timing,firstBody:c.samples[0].screen.bbox,safe:c.samples[0].screen.safe,shots:c.screens,combat:c.samples.filter(s=>s.name==='combat').map(s=>({tick:s.tick,calls:s.calls,camera:s.camera,screen:s.screen,events:s.events}))}));
 const comparison={browser:after.browser,dpr:1,backend:'ANGLE SwiftShader software, Chromium headless',method:'Both builds exercised using the same trusted touches and unchanged camera logic; compare real matching stages/hits rather than freezing game state. Timing: 24 rAF intervals, CPU render submit (not GPU timing).',opening:{before:before.cases.map(extract),after:after.cases.map(extract)},match:{before:trimSea(seaBefore),after:trimSea(seaAfter)}};
 await put('evidence/maritime-comparison.json',comparison);
 const paths=[...reports,'workflow/code.md','workflow/art-license.md','workflow/art-manifest.json','evidence/maritime-baseline.json','evidence/maritime-comparison.json','evidence/import-browser.json',short,'evidence/package.json','evidence/build.json',
  ...[...before.cases,...after.cases].flatMap(c=>Object.values(c.shots).map(s=>s.path)),
  ...[...seaBefore.cases,...seaAfter.cases].flatMap(c=>Object.values(c.screens).flatMap(s=>[s.path,s.exact]))];
 await mkdir('releases',{recursive:true});
 const evidence=await makeZip('releases/chroma-current-opening-evidence.zip',[...new Set(paths)].sort());
 const artifacts=[pack.play,pack.source,evidence];
 await writeFile('releases/SHA256SUMS',artifacts.map(a=>`${a.sha256}  ${a.path.split('/').at(-1)}`).join('\n')+'\n');
 await put('releases/manifest.json',{artifacts});
 console.log(JSON.stringify({artifacts:artifacts.map(({path,bytes,expandedBytes,sha256})=>({path,bytes,expandedBytes,sha256})),browser:after.browser,opening:comparison.opening.after.map(c=>({width:c.width,approach:c.approach,receivers:c.receiver.map(e=>e.tick)})),timing:{openingBefore:before.cases.map(c=>c.firstTiming),openingAfter:after.cases.map(c=>c.firstTiming),matchBefore:seaBefore.cases.map(c=>c.timing),matchAfter:seaAfter.cases.map(c=>c.timing)},suites:status}));
}
