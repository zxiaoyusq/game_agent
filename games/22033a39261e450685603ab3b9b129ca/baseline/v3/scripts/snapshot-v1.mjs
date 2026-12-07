import {mkdir,cp,access,readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const root='baseline/v1';
try{await access(root);throw Error('Baseline already exists');}catch(e){if(e.code!=='ENOENT')throw e;}
await mkdir(root,{recursive:true});
for(const path of ['README.md','package.json','package-lock.json','src','vendor','tests','scripts/build.mjs','scripts/check.mjs','scripts/check-extracted.mjs','scripts/pack.mjs','scripts/serve.mjs','workflow/prototype.md'])await cp(path,`${root}/${path}`,{recursive:true});
const b=await readFile(`${root}/workflow/prototype.md`);console.log({bytes:b.length,sha256:createHash('sha256').update(b).digest('hex')});
