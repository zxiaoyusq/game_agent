import assert from 'node:assert/strict';
import {cp,readdir,readFile,rm,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';

const original={
 'sea-view.js':'e5ac8dd26f10b6fc25c11f43571586ec60a783db383d35c10e86fb39516a28cf',
 'sea-model.js':'23526c3e0e9c9bde541d3d4845ad3de5b930e96acda08b5ffca0fe35eb30d731',
 'opening.js':'e4da855801d4052b26a8f4848a253ccde4a9f78ccb7247114957253104c8dfc4',
 'input.js':'e3b33c12f56efc6f03169aa20598ac600cd79b9a07b00aa57e92b9638b1173aa',
 'index.html':'ea83d147c511ec2cf39be094cafbc4261bab1bb41a7fdd891b196961534e97a1',
 'sea.html':'59d06738a786e18cfb229c71c2a91836f270ae6000bca4fa42e89e5e3357957b',
 'modes.html':'532d41f5b62093f5ab5873cec2e88d38eeb68d1f64360cddd33ef9bcf1319ec0',
 'main.js':'88b9b54684a169bb385d0ad15fb77b86d9645a4dbe40752743e851f15d5aac46',
};
const absent=['maritime.js','maritime.css'];
const replacements=[
 ['if(!training&&!rounded.length){','if(!training){'],
 ['let own=[','const own=['],
 ['inkLip[0]+inkLip[1]*noise(i*23+j)','.87+.18*noise(i*23+j)'],
 ['if(false){','if(hood){'],
 ['hood&&rounded.length===0&&trainingFixtures','hood&&trainingFixtures'],
 ['if(fixtures)fixtures(world);','fixtures?.(world);'],
 ['u.dive?(hood?.23:.68):1','hood&&u.dive?.19:1'],
 ["(role!==2||world.stage==='dive'),mouseAim", "(role!==2||world.stage==='dive')&&(role!==1||world.stage!=='move'),mouseAim"],
 ['    clear(){pads.forEach','  return {clear(){pads.forEach'],
 ["'SERVICE PONTOON'","'SELECT A MODE'"],
 ["'Choose a berth','', 'Duel Trial'","'Chroma Current','Delta Docks · 3 crews of 3 · 2:54. Cover the most ground. Four quick enemy hits send a unit back to its berth; dive on friendly paint to refill.','Duel Trial'"],
];
export async function maritimeBaseline(from,root='evidence/maritime-before-web'){
 await rm(root,{recursive:true,force:true});await cp(from,root,{recursive:true});
 for(const name of absent)await rm(`${root}/${name}`);
 for(const [name,sha] of Object.entries(original)){
  const p=`${root}/${name}`,src=await readFile(p,'utf8');
  const bytes=src.split('\n').filter(line=>!line.endsWith(' // maritime-layer')).map(line=>{
   if(!line.endsWith(' // maritime-replace'))return line;
   const pair=replacements.find(([from])=>line.includes(from));assert(pair,`${name}: ${line}`);
   return line.replace(...pair).replace(' // maritime-replace','');
  }).join('\n').replace('<link rel="stylesheet" href="./maritime.css">','');
  assert.equal(createHash('sha256').update(bytes).digest('hex'),sha,`upload baseline ${name}`);
  await writeFile(p,bytes);
 }
 await writeFile('evidence/maritime-baseline.json',JSON.stringify({root,from,method:'Restored pre-edit runtime bytes with uploaded SHA-256; remaining output bytes copied unchanged.',original,absent,files:await readdir(root)},null,2)+'\n');
 return root;
}
