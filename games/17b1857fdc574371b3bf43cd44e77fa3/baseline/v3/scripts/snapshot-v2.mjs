import {access,cp,mkdir,readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const expected='022d2c73c1403f3be4092f6eeb80decba2befebddd3d9b43f0c9a8a6cfddd283';
const sha=b=>createHash('sha256').update(b).digest('hex');
async function exists(p){try{await access(p);return true;}catch(e){if(e.code==='ENOENT')return false;throw e;}}
const source=(await Promise.all(['workflow/prototype.md','v2-prototype-record.md','baseline/v1/workflow/prototype.md'].map(async path=>({path,data:await exists(path)?await readFile(path):null}))));
const proto=source.find(x=>x.data&&sha(x.data)===expected);
assert(proto,`Missing original prototype: ${JSON.stringify(source.map(x=>[x.path,x.data&&sha(x.data)]))}`);
if(!await exists('workflow/prototype.md')){await mkdir('workflow',{recursive:true});await cp(proto.path,'workflow/prototype.md');}
assert.equal(sha(await readFile('workflow/prototype.md')),expected);
const root='baseline/v2';assert(!await exists(root),'V2 snapshot already exists; refusing to overwrite');
await mkdir(root+'/workflow',{recursive:true});await mkdir(root+'/scripts',{recursive:true});
for(const p of ['src','tests','vendor','README.md','package.json','package-lock.json','v2-code-record.md','workflow/prototype.md'])await cp(p,`${root}/${p}`,{recursive:true});
for(const name of ['build','check','check-extracted','import-check','pack','portrait-check','serve','snapshot-v1'])await cp(`scripts/${name}.mjs`,`${root}/scripts/${name}.mjs`);
await writeFile(root+'/origin.json',JSON.stringify({upload:'15be510add6a40018cbe0d8515509abf',prototypeSource:proto.path,prototypeSha256:expected},null,2)+'\n');
console.log(JSON.stringify({root,prototypeSource:proto.path,prototypeSha256:expected}));
