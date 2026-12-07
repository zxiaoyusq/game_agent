const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const root=path.resolve(__dirname,'..');
process.chdir(root);
const art=JSON.parse(fs.readFileSync('workflow/art-manifest.json','utf8'));
for(const {path:file,sha256} of art.assets){
  if(crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')!==sha256) throw Error(`美术哈希不符：${file}`);
}
fs.rmSync('dist',{recursive:true,force:true}); fs.mkdirSync('dist');
for(const file of ['index.html','style.css']) fs.copyFileSync(`src/${file}`,`dist/${file}`);
fs.cpSync('public/assets','dist/assets',{recursive:true});
const files=['content','rules','storage','ui','input','main'];
fs.writeFileSync('dist/game.js',files.map(x=>fs.readFileSync(`src/${x}.js`,'utf8')).join('\n'));
console.log('已构建离线入口 dist/index.html。');
