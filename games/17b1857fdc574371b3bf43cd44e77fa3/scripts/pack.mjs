import {mkdir,readdir,readFile,writeFile,rm} from 'node:fs/promises';
import {join,dirname} from 'node:path';
import {zipEntry,zipKey} from '../tools/zip-path.mjs';
import {inflateRawSync} from 'node:zlib';
import assert from 'node:assert/strict';
import {makeZip,sha,crc} from '../tools/zip-bytes.mjs';
export {makeZip};
async function walk(d){const out=[];for(const e of await readdir(d,{withFileTypes:true})){const p=join(d,e.name);out.push(...(e.isDirectory()?await walk(p):[p]));}return out.sort();}
await mkdir('releases',{recursive:true});await mkdir('evidence',{recursive:true});
const play=await makeZip('releases/color-war-r4-offline.zip',await walk('dist'),p=>zipKey(p).slice(5));assert(play.bytes<=10_000_000&&play.expandedBytes<=10_000_000);
const root='evidence/extracted-play';await rm(root,{recursive:true,force:true});await mkdir(root,{recursive:true});
const raw=await readFile(play.path),seen=[],identities=new Set();
for(let off=0;raw.readUInt32LE(off)===0x04034b50;){
 const len=raw.readUInt16LE(off+26),start=off+30+len+raw.readUInt16LE(off+28),size=raw.readUInt32LE(off+18),key=raw.toString('utf8',off+30,off+30+len),data=inflateRawSync(raw.subarray(start,start+size));
 const dst=zipEntry(root,key,identities);const entry=play.files[key];assert(entry);assert.equal(data.length,entry.bytes);assert.equal(crc(data),raw.readUInt32LE(off+14));assert.equal(sha(data),entry.sha256);
 await mkdir(dirname(dst),{recursive:true});await writeFile(dst,data);seen.push(key);off=start+size;
}
assert.deepEqual(seen.sort(),Object.keys(play.files).sort());
// Reports are separate from the frozen source archive (which they identify by SHA-256).
const source=await makeZip('releases/color-war-r4-source.zip',['README.md','package.json','package-lock.json',...await walk('src'),...await walk('scripts'),...await walk('tests'),...await walk('vendor'),...await walk('baseline'),...await walk('tools'),...await walk('docs')]);
assert(source.bytes<=10_000_000);
const out={node:process.version,diskExtraction:root,verifiedEntries:seen.length,offlineZipBudget:10000000,play,source};
await writeFile('evidence/package.json',JSON.stringify(out,null,2)+'\n');console.log(JSON.stringify({distBytes:play.expandedBytes,play:{bytes:play.bytes,sha256:play.sha256},source:{bytes:source.bytes,sha256:source.sha256},extracted:seen.length}));
