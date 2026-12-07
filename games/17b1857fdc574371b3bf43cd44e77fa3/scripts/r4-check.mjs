import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFile,writeFile,readdir,rm} from 'node:fs/promises';
import {makeZip,sha} from '../tools/zip-bytes.mjs';

const read=async path=>JSON.parse(await readFile(path,'utf8'));
const put=(path,data)=>writeFile(path,JSON.stringify(data,null,2)+'\n');
const pack=await read('evidence/package.json');
const archives=[pack.play,pack.source].map(({path,bytes,expandedBytes,sha256})=>({path,bytes,expandedBytes,sha256}));
const report={publishing:false,platform:process.platform,node:process.version,archives,suites:{},status:'running'};
const save=()=>put('evidence/import-browser.json',report);
await save();
async function verify(){
  for(const a of archives.slice(0,2))assert.equal(sha(await readFile(a.path)),a.sha256,a.path);
  for(const [path,e] of Object.entries(pack.source.files))assert.equal(sha(await readFile(path)),e.sha256,path);
  for(const folder of ['evidence/extracted-play','.game-agent/build','dist'])for(const [path,e] of Object.entries(pack.play.files)){
    assert.equal(sha(await readFile(`${folder}/${path}`)),e.sha256,`${folder}/${path}`);
  }
}
await verify();report.suites.frozen='passed';await save();
const paths=['evidence/build.json','evidence/package.json'];
for(const [name,limit] of [['short',60000],['tutorial360',45000],['exchange',60000],['legacy',50000],['long',325000],['duel',65000]]){
  const dir=name==='exchange'?'evidence/saltglass-exchange':`evidence/r4-${name}`;
  await rm(dir,{recursive:true,force:true});
  console.log(`R4 ${name}: running`);const start=performance.now();
  const result=spawnSync(process.execPath,['tools/r4-browser.mjs',name],{encoding:'utf8',timeout:limit,maxBuffer:2*1024*1024});
  const logfile=`evidence/r4-${name}.log`;paths.push(logfile);
  await writeFile(logfile,`${result.stdout??''}${result.stderr??''}${result.error??''}\n`);
  const files=(await readdir(dir).catch(e=>{if(e.code==='ENOENT')return [];throw e;})).filter(p=>/\.(json|png|jpg)$/.test(p)).sort();
  paths.push(...files.map(f=>`${dir}/${f}`));
  report.suites[name]={status:result.status===0?'passed':'failed',exit:result.status,signal:result.signal,ms:Math.round(performance.now()-start),log:logfile,report:`${dir}/report.json`};
  console.log(`R4 ${name}: ${report.suites[name].status}\n${result.stderr??''}${result.error??''}`);await save();
}
await verify();
const payload=await makeZip('releases/color-war-r4-evidence.zip',paths);
archives.push(({path:payload.path,bytes:payload.bytes,sha256:payload.sha256}));
const failures=Object.entries(report.suites).filter(([,s])=>s.status==='failed').map(([name])=>name);
report.status=failures.length?'partial':'passed';await save();await put('releases/color-war-r4-manifest.json',report);
if(failures.length)throw Error(`R4 browser suites failed: ${failures.join(', ')}`);
