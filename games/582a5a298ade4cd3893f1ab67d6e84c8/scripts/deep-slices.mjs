import fs from 'node:fs';
const d=fs.readFileSync('reference-inputs/js/dependencies.bundle.js','utf8');const i=fs.readFileSync('evidence/index.folded.txt','utf8');
const slices=[['gb-code',d,730000,741000],['loader-code',d,646000,660000],['geometry-code',d,627000,640000],['bootstrap-code',i,96000,103500]];
for(const [name,s,a,b] of slices)fs.writeFileSync('evidence/'+name+'.txt',s.slice(a,b));
const terms=['extraLoadAttempts','loadPromises','loadAttempt','onPlay','async["play"','async["start"','unpackGB','gameInteractive','VERSION'];
const hits=[];for(const [f,s] of [['index.folded.txt',i],['dependencies.bundle.js',d]])for(const t of terms){let p=-1,c=0;while((p=s.indexOf(t,p+1))>=0&&c++<5){if(f==='index.folded.txt'&&p<95000)continue;hits.push({file:f,term:t,char_offset:p,snippet:s.slice(Math.max(0,p-300),p+1800)});}}
fs.writeFileSync('evidence/deep-hits.json',JSON.stringify(hits,null,2));console.log('深层证据完成');
