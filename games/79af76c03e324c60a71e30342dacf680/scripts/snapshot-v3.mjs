import {access,cp,mkdir,readFile,writeFile,readdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const expected='022d2c73c1403f3be4092f6eeb80decba2befebddd3d9b43f0c9a8a6cfddd283';
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const root='baseline/v3';
await assert.rejects(access(root),{code:'ENOENT'});
let prototypeSource;
for(const path of ['v3-prototype-record.md','baseline/v1/workflow/prototype.md']){
 const bytes=await readFile(path).catch(e=>{if(e.code!=='ENOENT')throw e;});
 if(bytes&&sha(bytes)===expected){prototypeSource=path;break;}
}
assert(prototypeSource,'Original prototype missing or digest mismatch');
await mkdir('workflow',{recursive:true});await cp(prototypeSource,'workflow/prototype.md');
assert.equal(sha(await readFile('workflow/prototype.md')),expected);
const paths=['src','vendor','tests','README.md','package.json','package-lock.json','v3-code-record.md','v3-prototype-record.md','workflow/prototype.md'];
for(const f of await readdir('scripts'))if(f!=='snapshot-v3.mjs')paths.push(`scripts/${f}`);
const files={};
async function record(path){const entries=await readdir(path,{withFileTypes:true}).catch(e=>{if(e.code!=='ENOTDIR')throw e;});if(entries)for(const e of entries.sort((a,b)=>a.name.localeCompare(b.name)))await record(`${path}/${e.name}`);else{const hash=sha(await readFile(path));assert.equal(sha(await readFile(`${root}/${path}`)),hash);files[path]=hash;}}
for(const path of paths){
 if(path==='scripts/build.mjs'){
  const bridge="await import('./snapshot-v3.mjs');\n", text=await readFile(path,'utf8');
  await mkdir(`${root}/scripts`,{recursive:true});const original=text.startsWith(bridge)?text.slice(bridge.length):text;
  await writeFile(`${root}/${path}`,original);files[path]=sha(original);
 }else{await cp(path,`${root}/${path}`,{recursive:true,errorOnExist:true,force:false});await record(path);}
}
const origin={upload:'646c22451e4b43e1814c072527f165ca',declaredUploadSha256:'7ea59b97abfffdf0a3ab2e02731bcd106909b46a7c3ef2a46f40dddf699a346e',prototypeSource,prototypeSha256:expected,files};
await writeFile(`${root}/origin.json`,JSON.stringify(origin,null,2)+'\n');
console.log(JSON.stringify({root,prototypeSource,prototypeSha256:expected,view:files['src/view.js'],rules:files['src/rules.js'],duel:files['scripts/duel-check.mjs']}));
