import {chromium} from '../.game-agent/browser/node_modules/playwright/index.mjs';
import {readFile,writeFile,readdir,mkdir} from 'node:fs/promises';
import {makeZip,sha} from '../tools/zip-bytes.mjs';
import assert from 'node:assert/strict';
import {runR2} from '../tools/r2-browser.mjs';
import {runSea} from '../tools/sea-recheck.mjs';
import {exchangeBrowser} from '../tools/exchange-browser.mjs';
const root='evidence/extracted-play',report={publishing:false,status:'running',suites:{},deferred:['Duel full round','Trio full round','Breakwater full round settlement','physical devices and host']};
const save=()=>writeFile('evidence/import-browser.json',JSON.stringify(report,null,2)+'\n');
await mkdir('evidence',{recursive:true});
await save();
const failures=[];
async function suite(name,fn){
  report.suites[name]='running';await save();console.log(`${name}: running`);
  try{await fn();report.suites[name]='passed';console.log(`${name}: passed`);}
  catch(error){report.suites[name]='failed';failures.push(error);console.error(name,error.stack);}
  finally{await save();}
}
let pack;
await suite('fixed-offline-candidate',async()=>{
  pack=JSON.parse(await readFile('evidence/package.json','utf8'));
  report.archives=[pack.play,pack.source].map(({path,bytes,expandedBytes,sha256})=>({path,bytes,expandedBytes,sha256}));
  for(const {path,sha256} of report.archives)assert.equal(sha(await readFile(path)),sha256,path);
  for(const [path,entry] of Object.entries(pack.source.files))assert.equal(sha(await readFile(path)),entry.sha256,path);
  for(const folder of [root,'.game-agent/build','dist'])for(const [path,entry] of Object.entries(pack.play.files)){
    assert.equal(sha(await readFile(`${folder}/${path}`)),entry.sha256,`${folder}/${path}`);
  }
});
if(pack&&report.suites['fixed-offline-candidate']==='passed'){
  await suite('saltglass-browser-visual',async()=>{
    await exchangeBrowser(chromium,{root});
    const run=JSON.parse(await readFile('evidence/saltglass-exchange/report.json','utf8'));
    assert.equal(run.status,'passed');
    report.visual=run.cases.map(({viewport,delta,render,paired,measures})=>({viewport,delta,render,measures,paired:{firstSpray:paired.firstSpray.tick,firstHit:paired.hit.tick,blueReturn:paired.blue.tick,redReturn:paired.red.tick,overlap:paired.overlap.tick,release:paired.release.tick}}));
  });
  await suite('r2-natural-touch-three-viewports',()=>runR2(chromium,{root}));
  await suite('breakwater-touch-short',()=>runSea(chromium,{root,full:false,out:'evidence/breakwater-r2'}));
  await suite('evidence-archive',async()=>{
    const paths=['evidence/build.json','evidence/package.json'];
    for(const dir of ['evidence/saltglass-exchange','evidence/r2','evidence/breakwater-r2']){
      const names=await readdir(dir).catch(e=>{if(e.code==='ENOENT')return [];throw e;});
      paths.push(...names.filter(p=>/\.(json|png|jpg)$/.test(p)).sort().map(p=>`${dir}/${p}`));
    }
    const {path,bytes,sha256}=await makeZip('releases/color-war-saltglass-evidence.zip',paths);
    report.archives.push({path,bytes,sha256});
  });
}
report.status=failures.length?'failed':'passed';await save();
await writeFile('releases/color-war-saltglass-manifest.json',JSON.stringify(report,null,2)+'\n');
if(failures.length)throw new AggregateError(failures,'R2 fixed-candidate acceptance failed');
