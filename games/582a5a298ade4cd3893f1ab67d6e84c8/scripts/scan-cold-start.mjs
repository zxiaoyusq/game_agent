import fs from 'node:fs';
const files=['reference-inputs/js/index.js','reference-inputs/js/dependencies.bundle.js'];
fs.mkdirSync('evidence',{recursive:true});
for(const file of files){
 const text=fs.readFileSync(file,'utf8');
 const terms=['function a0_','parseInt','webpackJsonp','LoadingFinished','loadGroup','loadAsset','inflate','decodeAudioData','texImage2D','compileShader','createImageBitmap','Worker','Promise','fetch(','BufferGeometry','quant','loadIdle','gameLoadingFinished','onLoadError'];
 const out={file,chars:text.length,head:text.slice(0,1000),tail:text.slice(-5000),hits:[]};
 for(const term of terms){let p=-1,count=0;while((p=text.indexOf(term,p+1))>=0&&count++<15)out.hits.push({term,char_offset:p,snippet:text.slice(Math.max(0,p-250),p+650)});}
 fs.writeFileSync('evidence/'+file.split('/').pop()+'.scan.json',JSON.stringify(out,null,2));
 console.log('扫描完成',file,'命中',out.hits.length);
}
