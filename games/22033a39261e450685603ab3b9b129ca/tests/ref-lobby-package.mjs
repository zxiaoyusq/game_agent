import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {deflateRawSync,inflateRawSync,crc32} from 'node:zlib';
import assert from 'node:assert/strict';

export const files = ['reference-lobby.html','reference-lobby.css','reference-lobby.js','ref-lobby-icons.js','ref-lobby-pattern.svg','ref-lobby-result.js','ref-lobby-stage.js'];
export const sha = b => createHash('sha256').update(b).digest('hex');
const out='evidence/r3a';
async function zip(filename,paths,base='') {
  const local=[],central=[],digests={};let offset=0;
  for (const path of paths) {
    const name=Buffer.from(path), bytes=await readFile(base+path), deflated=deflateRawSync(bytes), crc=crc32(bytes);
    const l=Buffer.alloc(30), c=Buffer.alloc(46);
    l.writeUInt32LE(0x04034b50);c.writeUInt32LE(0x02014b50);c.writeUInt16LE(20,4);
    for(const [head,o] of [[l,0],[c,2]]) {
      head.writeUInt16LE(20,4+o);head.writeUInt16LE(8,8+o);head.writeUInt16LE(33,12+o);
      head.writeUInt32LE(crc,14+o);head.writeUInt32LE(deflated.length,18+o);head.writeUInt32LE(bytes.length,22+o);head.writeUInt16LE(name.length,26+o);
    }
    c.writeUInt32LE(offset,42);local.push(l,name,deflated);central.push(c,name);offset+=30+name.length+deflated.length;digests[path]=sha(bytes);
  }
  const dir=Buffer.concat(central),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(paths.length,8);end.writeUInt16LE(paths.length,10);end.writeUInt32LE(dir.length,12);end.writeUInt32LE(offset,16);
  const bytes=Buffer.concat([...local,dir,end]);const path=`${out}/${filename}`;
  await writeFile(path,bytes);
  const raw=await readFile(path), entries=new Map();let at=0;
  while(raw.readUInt32LE(at)===0x04034b50) {
    const n=raw.readUInt16LE(at+26),start=at+30+n,size=raw.readUInt32LE(at+18),name=raw.toString('utf8',at+30,start);
    const data=inflateRawSync(raw.subarray(start,start+size));assert.equal(sha(data),digests[name]);assert.equal(crc32(data),raw.readUInt32LE(at+14));entries.set(name,data);at=start+size;
  }
  assert.equal(at,offset);assert.deepEqual([...entries.keys()],paths);
  return {artifact:{path,bytes:raw.length,sha256:sha(raw),entries:digests},entries};
}
export async function packageR3A(root,legacy) {
  await mkdir(out,{recursive:true});
  const merge=await zip('r3a-merge.zip',[...files.map(p=>`src/${p}`),'tests/reference-lobby.test.mjs','tests/reference-lobby-browser.test.mjs','tests/ref-lobby-package.mjs']);
  const sample=await zip('r3a-offline.zip',[...files,...legacy.filter(p=>!files.includes(p))],`${root}/`);
  return {merge:merge.artifact,sample:sample.artifact,entries:sample.entries};
}
