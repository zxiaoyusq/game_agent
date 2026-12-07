import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {deflateRawSync} from 'node:zlib';
import {zipEntry,zipKey} from './zip-path.mjs';
export const sha=b=>createHash('sha256').update(b).digest('hex');
export function crc(b){let n=-1;for(const byte of b){n^=byte;for(let i=0;i<8;i++)n=(n>>>1)^(-(n&1)&0xedb88320);}return (~n)>>>0;}
function header(size,fields){const b=Buffer.alloc(size);for(const [i,n,w] of fields)w===4?b.writeUInt32LE(n,i):b.writeUInt16LE(n,i);return b;}
export async function makeZip(path,paths,map=x=>x){
 let offset=0,bytes=0;const local=[],central=[],manifest=Object.create(null),seen=new Set();
 for(const p of paths){const key=zipKey(map(p));zipEntry('.',key,seen);const name=Buffer.from(key),data=await readFile(p),comp=deflateRawSync(data,{level:9}),checksum=crc(data);bytes+=data.length;manifest[key]={bytes:data.length,sha256:sha(data)};
  local.push(header(30,[[0,0x04034b50,4],[4,20],[6,2048],[8,8],[12,33],[14,checksum,4],[18,comp.length,4],[22,data.length,4],[26,name.length]]),name,comp);
  central.push(header(46,[[0,0x02014b50,4],[4,20],[6,20],[8,2048],[10,8],[14,33],[16,checksum,4],[20,comp.length,4],[24,data.length,4],[28,name.length],[42,offset,4]]),name);
  offset+=30+name.length+comp.length;
 }
 const dir=Buffer.concat(central),zip=Buffer.concat([...local,dir,header(22,[[0,0x06054b50,4],[8,paths.length],[10,paths.length],[12,dir.length,4],[16,offset,4]])]);
 await writeFile(path,zip);return {path,bytes:zip.length,expandedBytes:bytes,sha256:sha(zip),files:manifest};
}
