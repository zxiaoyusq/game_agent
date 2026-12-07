// Deterministic offline archive from the exact build checked by import-check.
const builtin = name => import('node:' + name);
const {createHash} = await builtin('crypto');
const {readdir,readFile,writeFile} = await builtin('fs/promises');
const {join} = await builtin('path');
const {crc32,deflateRawSync} = await builtin('zlib');

const hash = b => createHash('sha256').update(b).digest('hex');
export async function offlineCandidate(root, out) {
 const names=['index.html','public/assets/harvest93047/field-red-soil-256.webp'];
 async function enumerate(dir) {
  for(const entry of await readdir(join(root,dir),{withFileTypes:true})) {
   const file=`${dir}/${entry.name}`;
   if(entry.isDirectory()) await enumerate(file);
   else if(entry.isFile() && !/\.(?:md|patch)$/i.test(file)) names.push(file);
  }
 }
 await enumerate('game'); names.sort();
 const locals=[], central=[], files={}; let offset=0;
 for(const name of names) {
  const bytes=await readFile(join(root,name)), data=deflateRawSync(bytes,{level:9}), path=Buffer.from(name);
  const local=Buffer.alloc(30), directory=Buffer.alloc(46), crc=crc32(bytes);
  local.writeUInt32LE(0x04034b50,0); local.writeUInt16LE(20,4); local.writeUInt16LE(0x800,6);
  local.writeUInt16LE(8,8); local.writeUInt16LE(33,12); local.writeUInt32LE(crc,14);
  local.writeUInt32LE(data.length,18); local.writeUInt32LE(bytes.length,22); local.writeUInt16LE(path.length,26);
  directory.writeUInt32LE(0x02014b50,0); directory.writeUInt16LE(20,4); local.copy(directory,6,4,30);
  directory.writeUInt32LE(offset,42); locals.push(local,path,data); central.push(directory,path);
  offset+=local.length+path.length+data.length; files[name]={size:bytes.length,sha256:hash(bytes)};
 }
 const index=Buffer.concat(central), end=Buffer.alloc(22);
 end.writeUInt32LE(0x06054b50,0); end.writeUInt16LE(names.length,8); end.writeUInt16LE(names.length,10);
 end.writeUInt32LE(index.length,12); end.writeUInt32LE(offset,16);
 const zip=Buffer.concat([...locals,index,end]), filename='harvest-93047-v171-r3-offline.zip';
 const manifest={filename,sha256:hash(zip),bytes:zip.length,fileCount:names.length,files};
 await writeFile(join(out,filename),zip);
 await writeFile(join(out,'candidate-sha256.json'),JSON.stringify(manifest,null,2)+'\n');
 return {filename,sha256:manifest.sha256,bytes:zip.length,fileCount:names.length};
}
