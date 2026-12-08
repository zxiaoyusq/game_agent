const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const root=path.resolve(process.argv[2]||'analysis/v232_online_candidate/game');
const model=require(path.join(root,'online-challenge-model.js')),window={};
vm.runInNewContext(fs.readFileSync(path.join(root,'level-config.js'),'utf8'),{window});
function crop(mask){
 const rows=mask.map((row,i)=>row.some(Boolean)?i:-1).filter(i=>i>=0);
 const cols=mask[0].map((_,i)=>mask.some(row=>row[i])?i:-1).filter(i=>i>=0);
 return mask.slice(rows[0],rows.at(-1)+1).map(row=>row.slice(cols[0],cols.at(-1)+1).map(Number));
}
const transpose=mask=>mask[0].map((_,i)=>mask.map(row=>row[i]));
const ids=new Set(),shapes=new Set();
for(let day=0;day<24;day++){
 const config=model.configFor(day),source=window.oneConnectLevels.levels.find(x=>x.level===config.sourceLevel);
 assert(source&&source.generator&&source.movement==='static','must use an existing native static level');
 const mask=source.generator.mask,dimensions=source.boardSize||{rows:6,cols:12};
 assert.equal(mask.length,dimensions.rows);
 assert(mask.every(row=>row.length===dimensions.cols));
 const nativeShape=crop(mask),portrait=JSON.stringify(config.mask);
 assert([JSON.stringify(nativeShape),JSON.stringify(transpose(nativeShape))].includes(portrait),'preview must be the exact cropped native mask or its transpose: '+config.sourceLevel);
 assert.equal(mask.flat().filter(Boolean).length,config.mask.flat().filter(Boolean).length);
 ids.add(config.sourceLevel);shapes.add(portrait);
}
assert.equal(ids.size,24);assert.equal(shapes.size,24);
console.log('24 unique challenge layouts match verified native level configuration geometry PASS');
