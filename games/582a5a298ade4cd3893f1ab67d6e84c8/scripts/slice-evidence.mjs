import fs from 'node:fs';
const dep=fs.readFileSync('reference-inputs/js/dependencies.bundle.js','utf8'),idx=fs.readFileSync('evidence/index.folded.txt','utf8');
const ranges=[['dependency-loader',dep,615000,650000],['gb-unpack',dep,680000,699300],['webpack-bootstrap',idx,94000,104000],['title-input',idx,idx.indexOf('async["onPlay"'),idx.indexOf('async["onPlay"')+6000]];
for(const [name,s,start,end] of ranges)if(start>=0)fs.writeFileSync('evidence/'+name+'.txt',s.slice(start,end));
for(const term of ['unpackGBObject','extraLoadAttempts','promiseCache','loadGB','decompress','inflate','quantize']){let p=dep.indexOf(term);console.log(term,p,dep.slice(Math.max(0,p-100),p+350));}
