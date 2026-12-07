import {mkdir,readdir,readFile,writeFile,rm} from 'node:fs/promises';
import {join,dirname,resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {deflateRawSync,inflateRawSync} from 'node:zlib';
import assert from 'node:assert/strict';
const sha=b=>createHash('sha256').update(b).digest('hex');
function crc(b){let n=-1;for(const byte of b){n^=byte;for(let i=0;i<8;i++)n=(n>>>1)^(-(n&1)&0xedb88320);}return (~n)>>>0;}
function header(size,fields){const b=Buffer.alloc(size);for(const [i,n,w] of fields)w===4?b.writeUInt32LE(n,i):b.writeUInt16LE(n,i);return b;}
async function walk(d){const out=[];for(const e of await readdir(d,{withFileTypes:true})){const p=join(d,e.name);out.push(...(e.isDirectory()?await walk(p):[p]));}return out.sort();}
export async function makeZip(path,paths,map=x=>x){
 let offset=0,bytes=0;const local=[],central=[],manifest={};
 for(const p of paths){const key=map(p),name=Buffer.from(key),data=await readFile(p),comp=deflateRawSync(data,{level:9}),checksum=crc(data);bytes+=data.length;manifest[key]={bytes:data.length,sha256:sha(data)};
  local.push(header(30,[[0,0x04034b50,4],[4,20],[6,2048],[8,8],[12,33],[14,checksum,4],[18,comp.length,4],[22,data.length,4],[26,name.length]]),name,comp);
  central.push(header(46,[[0,0x02014b50,4],[4,20],[6,20],[8,2048],[10,8],[14,33],[16,checksum,4],[20,comp.length,4],[24,data.length,4],[28,name.length],[42,offset,4]]),name);
  offset+=30+name.length+comp.length;
 }
 const dir=Buffer.concat(central),zip=Buffer.concat([...local,dir,header(22,[[0,0x06054b50,4],[8,paths.length],[10,paths.length],[12,dir.length,4],[16,offset,4]])]);
 await writeFile(path,zip);return {path,bytes:zip.length,expandedBytes:bytes,sha256:sha(zip),files:manifest};
}
await mkdir('releases',{recursive:true});await mkdir('evidence',{recursive:true});
const play=await makeZip('releases/chroma-current-offline.zip',await walk('dist'),p=>p.slice(5));assert(play.bytes<=10_000_000&&play.expandedBytes<=10_000_000);
const root='evidence/extracted-play';await rm(root,{recursive:true,force:true});await mkdir(root,{recursive:true});
const raw=await readFile(play.path),seen=[];
for(let off=0;raw.readUInt32LE(off)===0x04034b50;){
 const len=raw.readUInt16LE(off+26),start=off+30+len+raw.readUInt16LE(off+28),size=raw.readUInt32LE(off+18),key=raw.toString('utf8',off+30,off+30+len),data=inflateRawSync(raw.subarray(start,start+size));
 const dst=resolve(root,key);assert(dst.startsWith(resolve(root)+'/'));assert.equal(crc(data),raw.readUInt32LE(off+14));assert.equal(sha(data),play.files[key].sha256);
 await mkdir(dirname(dst),{recursive:true});await writeFile(dst,data);seen.push(key);off=start+size;
}
assert.deepEqual(seen.sort(),Object.keys(play.files).sort());
const source=await makeZip('releases/chroma-current-source.zip',['README.md','package.json','package-lock.json',...await walk('workflow'),...await walk('src'),...await walk('scripts'),...await walk('tests'),...await walk('vendor'),...await walk('baseline'),...await walk('tools'),...await walk('docs/original-reference'),...await walk('docs/original-opening')]);
assert(source.bytes<=10_000_000);
const out={node:process.version,diskExtraction:root,verifiedEntries:seen.length,offlineZipBudget:10000000,play,source};
await writeFile('evidence/package.json',JSON.stringify(out,null,2)+'\n');console.log(JSON.stringify({distBytes:play.expandedBytes,play:{bytes:play.bytes,sha256:play.sha256},source:{bytes:source.bytes,sha256:source.sha256},extracted:seen.length}));
