import {mkdir,rm,cp,access,readFile,writeFile,readdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {installLobby} from './r4-lobby-assets.mjs';
const three='0.170.0';
async function exists(p){try{await access(p);return true;}catch{return false;}}
if(!(await exists('vendor/three.module.js'))){
  const from='node_modules/three';
  if(JSON.parse(await readFile(`${from}/package.json`)).version!==three)throw Error('Unexpected Three.js version');
  await mkdir('vendor',{recursive:true});
  await cp(`${from}/build/three.module.js`,'vendor/three.module.js');await cp(`${from}/LICENSE`,'vendor/LICENSE');
}
const sha=async path=>createHash('sha256').update(await readFile(path)).digest('hex');
const provenance={version:three,license:'MIT',npm:'https://registry.npmjs.org/three/-/three-0.170.0.tgz',files:{'three.module.js':await sha('vendor/three.module.js'),LICENSE:await sha('vendor/LICENSE')}};
if(await exists('vendor/provenance.json')){
  const known=JSON.parse(await readFile('vendor/provenance.json'));if(JSON.stringify(known)!==JSON.stringify(provenance))throw Error('Vendored runtime digest mismatch');
}else await writeFile('vendor/provenance.json',JSON.stringify(provenance,null,2)+'\n');
await rm('dist',{recursive:true,force:true});await cp('src','dist',{recursive:true});await mkdir('dist/vendor',{recursive:true});
for(const [src,out] of [['three.module.js','three.module.js'],['LICENSE','LICENSE.txt'],['provenance.json','provenance.json']])await cp('vendor/'+src,'dist/vendor/'+out);
const lobbyInputs=await installLobby('dist');
await mkdir('evidence',{recursive:true});
const paths=[...(await readdir('src')).map(name=>'src/'+name),'package-lock.json','vendor/three.module.js','vendor/LICENSE'];
const fingerprints=Object.fromEntries(await Promise.all(paths.map(async p=>[p,await sha(p)])));
const log={command:'npm run build',node:process.version,entry:'dist/index.html',provenance,lobbyInputs,fingerprints};
await writeFile('evidence/build.json',JSON.stringify(log,null,2)+'\n');console.log(JSON.stringify(log));
// Freeze both archives from the exact build being submitted to import checks.
await import('./pack.mjs');
