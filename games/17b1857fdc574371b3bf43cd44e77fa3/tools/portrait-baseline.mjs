import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {cp,readFile,readdir,rm,writeFile} from 'node:fs/promises';

const upload='5d664cbd4e1e09b111ea417c2aa0679a9c7c1ff2b646ed561a3b93f9a9fb8a2f';
const sha=b=>createHash('sha256').update(b).digest('hex');
const edits={
 'sea-camera.js': ['f579ffcce362255374680d325b4e1362d3486b3169bf9b275b04bfd44a1c4995',s=>s
   .replace(/    \/\/ On tall screens,[\s\S]*?const height=5\.42-\.24\*opening,horizon=height\/Math\.tan\(pitch\*Math\.PI\/180\);/,'    const height=5.42,horizon=height/Math.tan((calibration?45:49)*Math.PI/180);')
   .replace(/    const lift=clamp\([^\n]+\n    if\(!calibration\)[^\n]+/, '    if(!calibration){camera.setViewOffset(w,h,0,-h*.025,w,h);}')],
 'sea-view.js': ['5e234d1194d5fe51d3b9c3465af1b02b6e0e4df27d39bf8a3d29e42837a9fc14',s=>s
   .replace('as trainingWater,launchSeaFar,','as trainingWater,')
   .replace('...launchSeaFar,T.SRGBColorSpace','.28,.60,.66,T.SRGBColorSpace')],
 'launch-art.js': ['87f4657c89bc1b83b1df89dbcdbe4ad09d919646752f16088ab9fa6a0d67ce52',s=>s
   .replace('// Shader output is display RGB (this custom material has no colorspace chunk).\nexport const launchSeaFar=[.34,.70,.82];\n','')
   .replace(/  vec3 near=mix[\s\S]*?(?=\n}\x60)/,`  vec3 near=mix(vec3(.087,.37,.48),vec3(.20,.57,.63),.48+.25*swell+.12*warp);
  near+=vec3(.030,.045,.049)*silk+vec3(.011,.018,.020)*b*fine;
  float far=smoothstep(6.,31.,distance(q,cameraPosition.xz));
  gl_FragColor=vec4(mix(near,vec3(.28,.60,.66),far),1.);`)
   .replace('0x1455a3:0xbb343a,tape=blue?0x51b6ed:0xfa8e79','0x1679ac:0xd64d46,tape=blue?0x7cccdf:0xf6a37f')
   .replace('0x293f66:0x67353c','0x315360:0x714c46')
   .replace('ball,cloth,0,.764,-.173','ball,white,0,.764,-.173')
   .replace('box,tape,0,.782,-.237','box,cloth,0,.782,-.237')
   .replace('ball,cloth,0,.105,-.012','ball,white,0,.105,-.012')],
};
export async function portraitBaseline(from){
 const root='evidence/portrait-before-web',files={};
 await rm(root,{recursive:true,force:true});await cp(from,root,{recursive:true});
 for(const entry of (await readdir(root,{recursive:true,withFileTypes:true})).filter(e=>e.isFile())){
  const path=`${entry.parentPath}/${entry.name}`,name=path.slice(root.length+1);
  const candidate=await readFile(path),edit=edits[name];
  if(edit){
   const [expected,undo]=edit,before=undo(candidate.toString('utf8'));
   assert.equal(sha(before),expected,`Uploaded version of ${name}`);
   await writeFile(path,before);files[name]={before:expected,after:sha(candidate)};
  }else files[name]={before:sha(candidate),after:sha(candidate)};
 }
 assert(Object.keys(edits).every(name=>files[name]?.before!==files[name]?.after));
 await writeFile('evidence/portrait-hashes.json',JSON.stringify({upload,method:'Reverse only three visual files in a copy of the extracted Web root and verify the pre-edit SHA-256; all other files are identical.',files},null,2)+'\n');
 return root;
}
