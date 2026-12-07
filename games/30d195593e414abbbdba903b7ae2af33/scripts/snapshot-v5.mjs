import {cp,mkdir,readdir} from 'node:fs/promises';
const root='baseline/v5';
await mkdir(`${root}/vendor`,{recursive:true});
for(const name of await readdir('src')) await cp(`src/${name}`,`${root}/${name}`,{force:false,errorOnExist:true});
for(const name of ['three.module.js','LICENSE'])await cp(`vendor/${name}`,`${root}/vendor/${name}`,{force:false,errorOnExist:true});
