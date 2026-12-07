import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {cp,mkdir,readFile,rm,writeFile} from 'node:fs/promises';

// Rebuild the imported source's original Web output using exact original bytes
// for the two edited runtime modules. This is not the separately reported ZIP.
const original={
 'opening-rules.js':'6310ece6c4e763d6c4d89d7aa24ec9e7edc06c8879bc5713cd67435ece346a85',
 'sea-view.js':'8be668a0b0e854183a3747977958721251af53c1dc929f397e27e75be8719616',
};
function undo(text,start,end,replacement){
 const a=text.indexOf(start),b=text.indexOf(end,a);
 assert(a>=0&&b>a);return text.slice(0,a)+replacement+text.slice(b);
}
export async function openingBaseline(from='evidence/extracted-play'){
 const root='evidence/opening-before-web';
 const rule=undo((await readFile(`${from}/opening-rules.js`,'utf8')).replace('{CELL,COLS','{COLS'),
  '      // Prime every column','\n    }\n    if(e.type===\'receiver\'',`      // The target's impact triggers the training deck's blue primer strip.
      for(let i=0;i<world.cells.length;i++){
        const [px,pz]=center(i);
        if(world.cells[i]===0&&px>=5.5&&px<6.5&&pz>=7.5&&pz<11.5){world.cells[i]=u.team;world.version++;}
      }`);
 const view=undo((await readFile(`${from}/sea-view.js`,'utf8')).replace('{CELL,DECK','{DECK'),
  '    // The training primer','    each((i,t,x,y)=>{ctx.fillStyle=dark[t];','');
 const files={'opening-rules.js':rule,'sea-view.js':view};
 for(const [name,text] of Object.entries(files))assert.equal(createHash('sha256').update(text).digest('hex'),original[name],name);
 await rm(root,{recursive:true,force:true});await cp(from,root,{recursive:true});
 for(const [name,text] of Object.entries(files))await writeFile(`${root}/${name}`,text);
 await mkdir('evidence/opening-before',{recursive:true});
 await writeFile('evidence/opening-before/provenance.json',JSON.stringify({root,from,method:'Restored changed runtime files to verified pre-edit SHA-256; all other output bytes from imported source build.',original,reportedExternalZipTested:false},null,2)+'\n');
 return root;
}
