import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {cp,mkdir,readFile,rm,writeFile} from 'node:fs/promises';

// SHA-256 from the clean, pre-edit import:build of the supplied R1 source.
const protectedFiles={
 'input.js':'e8de78bf2ec7fb36f6f26cb6f90bed08a660ac61c5c613b5d385682322bb3afd',
 'opening-rules.js':'c9f177b4c0bbb5bc6f5b51ae045c45b8386d90e04046bab75c0465dc1705549e',
 'sea-rules.js':'9488d70100c33401310927159db2d28fe1cc7872b05138334a56ad159c457ab0',
 'rules.js':'71620e84f1272aa6b8c8891c45000b92e29a2922514266d7cc46e6bb606d6b68',
 'index.html':'767611be2ab2f67271c0c911de19d8c7c5d169104c2fe7b2c811db0d0308a027',
 'modes.html':'0765dd1414049fbd00f52ea0d782606a26845c2fb9afc3864abd9d47d25f4af6',
 'maritime.js':'26151d7c4a6c332a923633a0910cd081dbcc95cacd6038d4dfac96e94669ac74',
 'sea.js':'792ccfa7c280981f1c8ab7eaa854de58cfe0dbd49bd43b5757014865218709ba',
 'trio.js':'e6c0d8aaf2e2306c7613dd51a9169120eb471a3493a0b2c49f6fbf5abda093fd',
 'main.js':'1053394cde9e37cccaf029b4d91bcdfb4d00d4ac1835e4e977da1e7fe25e8ad2',
 'r1-art.js':'a9bb71e2ed5f0f294098a9b1ab7b266ed0399de6c4d98e7af5a6439ca97442a6',
 'vendor/three.module.js':'ce1fa418de16a19495a9f72495580e3015d7745c296d3ce0485897f902ddedfb',
};
const inverted={
 'r1.css':['25e77682ab19ff9331837192c100632a42bec01bfe05f2f8ff24184597056b7d',s=>s.slice(0,s.indexOf('\n/* Launch candidate:'))],
 'opening.js':['25fd3a617698479b7aeef1b885266ed5a20fd375fa675a4cebf950e2e0af6ff8',s=>s.replace('Drag left stick','Move with the left stick').replaceAll('Aim with right stick','Aim with the right stick').replace('a.dive?.70:1.37','a.dive?.70:1.26')],
 'sea-camera.js':['13fdb63739c9b4d1ad97074c191323d4ca58a4b121522f57f06db57993078d66',s=>s.replace('z=u.z-.96','z=u.z-.55').replace('height=5.42','height=5.0').replace('Math.tan((calibration?45:49)*','Math.tan(50*').replace(':57.6;',':55.4;')],
 'sea-model.js':['ca9b913f9534eb6cea334ed59609c433646fc3d454928aad91267d585d393247',s=>s.replace('training=false,trainingRig','training=false').replace(/  if\(training&&trainingRig\)[^\n]+\n  else if\(training\)/,'  if(training)').replace('/${Boolean(trainingRig)}','')],
 'sea-view.js':['5b62c8356bf7d225b84f0a040f5f524fb0873842656f141d121fb0cf44b3ef9b',s=>s.replace(/^import .* from '\.\/launch-art\.js';$/m,"import {trainingWater,trainingDeck,trainingMarks,curvedGate} from './r1-art.js';").replace('scene.background.setRGB(.28,.60,.66,T.SRGBColorSpace);sun.intensity=1.65','scene.background.setHex(0x167ada);sun.intensity=1.7').replace(',training,training?launchRig:undefined)',',training)').replace('2*Math.hypot(camera.position.y,camera.position.z-follow.z)','2*6.175')],
};
const digest=b=>createHash('sha256').update(b).digest('hex');
export async function launchBaseline(from){
 const root='evidence/launch-before-web',hashes={};
 await mkdir('evidence',{recursive:true});await rm(root,{recursive:true,force:true});await cp(from,root,{recursive:true});
 for(const [name,sha256] of Object.entries(protectedFiles)){
  assert.equal(digest(await readFile(`${root}/${name}`)),sha256,name);
  hashes[name]={before:sha256,after:sha256,unchanged:true};
 }
 for(const [name,[sha256,undo]] of Object.entries(inverted)){
  const candidate=await readFile(`${root}/${name}`,'utf8'),original=undo(candidate);
  assert.equal(digest(original),sha256,name);
  await writeFile(`${root}/${name}`,original);
  hashes[name]={before:sha256,after:digest(candidate),unchanged:false};
 }
 await rm(`${root}/launch-art.js`);
 await writeFile('evidence/launch-hashes.json',JSON.stringify({upload:'a6bc572a7bb34348c645c94a04295789c36a6b03e1a854818a4e910a4df11f56',method:'Clean import:build SHA-256 + byte-verified reverse presentation edits in a separate Web root.',hashes},null,2)+'\n');
 return root;
}
