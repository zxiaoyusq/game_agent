// Project-level, zero-dependency static build. Preserves exactly the original
// 185 mapped source files. No framework, SDK, source or platform changes.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const root=__dirname,dist=path.join(root,'dist');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const map=fs.readFileSync(path.join(root,'source-file-map.csv'),'utf8').replace(/^\uFEFF/,'').trimEnd().split(/\r?\n/).slice(1).map(line=>{
  const m=line.match(/^([^,]+),(\d+),([a-f0-9]{64}),/);assert(m,`Invalid manifest line ${line}`);return {rel:m[1],bytes:Number(m[2]),sha256:m[3]};
});
assert.equal(map.length,185);assert.equal(new Set(map.map(r=>r.rel)).size,185);
const verify=(file,r)=>{const stat=fs.lstatSync(file);assert(stat.isFile()&&!stat.isSymbolicLink(),`Not regular ${r.rel}`);const b=fs.readFileSync(file);assert.equal(b.length,r.bytes,`Size ${r.rel}`);assert.equal(sha(b),r.sha256,`SHA ${r.rel}`);};
function safe(base,rel){assert(!path.isAbsolute(rel)&&!rel.split('/').includes('..'));const target=path.resolve(base,rel);assert(target.startsWith(base+path.sep));return target;}
// All inputs must match before any output is written.
for(const row of map) verify(safe(root,row.rel),row);
fs.mkdirSync(dist,{recursive:true});
for(const row of map){const src=safe(root,row.rel),dest=safe(dist,row.rel);fs.mkdirSync(path.dirname(dest),{recursive:true});if(!fs.existsSync(dest))fs.copyFileSync(src,dest,fs.constants.COPYFILE_EXCL);verify(dest,row);}
function list(dir){return fs.readdirSync(dir,{withFileTypes:true}).flatMap(e=>{const p=path.join(dir,e.name);assert(!e.isSymbolicLink());return e.isDirectory()?list(p):[path.relative(dist,p).replace(/\\/g,'/')];});}
assert.deepEqual(list(dist).sort(),map.map(r=>r.rel).sort(),'Unexpected output file');
const gb=map.filter(r=>r.rel.endsWith('.gb'));assert.equal(gb.length,47);assert.equal(gb.reduce((s,r)=>s+r.bytes,0),31155084);
console.log(JSON.stringify({status:'PASS',scope:'Static build output only, no browser/AHA acceptance',originalFiles:map.length,verifiedOutputFiles:map.length,gbFiles:gb.length,gbBytes:gb.reduce((s,r)=>s+r.bytes,0),allOutputBytes:map.reduce((s,r)=>s+r.bytes,0),entry:'dist/index.html'}));
