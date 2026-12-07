// 原生 ZIP：固定时间戳，生成后按本地条目解压并逐字节对照。
const fs=require('node:fs');
const path=require('node:path');
const z=require('node:zlib');
const crypto=require('node:crypto');
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const table=Array.from({length:256},(_,i)=>{for(let j=0;j<8;j++)i=(i>>>1)^((i&1)?0xedb88320:0);return i;});
function crc(b){let c=0xffffffff;for(const i of b)c=(c>>>8)^table[(c^i)&255];return (c^0xffffffff)>>>0;}
function entries(p){const st=fs.statSync(p);return st.isDirectory()?fs.readdirSync(p).sort().flatMap(n=>entries(`${p}/${n}`)):[p];}
function zip(dest,files){
  const chunks=[], central=[];let offset=0, size=0;
  for(const [name,data] of files){
    const n=Buffer.from(name), d=z.deflateRawSync(data,{level:9}), c=crc(data);
    const local=Buffer.alloc(30), cd=Buffer.alloc(46);
    local.writeUInt32LE(0x04034b50);local.writeUInt16LE(20,4);local.writeUInt16LE(0x800,6);local.writeUInt16LE(8,8);local.writeUInt16LE(33,12);local.writeUInt32LE(c,14);local.writeUInt32LE(d.length,18);local.writeUInt32LE(data.length,22);local.writeUInt16LE(n.length,26);
    cd.writeUInt32LE(0x02014b50);cd.writeUInt16LE(20,4);local.copy(cd,6,4,30);cd.writeUInt32LE(offset,42);
    chunks.push(local,n,d);central.push(cd,n);offset+=local.length+n.length+d.length;size+=data.length;
  }
  const directory=Buffer.concat(central);const end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(files.length,8);end.writeUInt16LE(files.length,10);end.writeUInt32LE(directory.length,12);end.writeUInt32LE(offset,16);
  fs.writeFileSync(dest,Buffer.concat([...chunks,directory,end]));
  const archive=fs.readFileSync(dest);offset=0;
  for(const [name,data] of files){const comp=archive.readUInt32LE(offset+18),n=archive.readUInt16LE(offset+26),start=offset+30+n;
    if(archive.subarray(offset+30,start).toString()!==name||!z.inflateRawSync(archive.subarray(start,start+comp)).equals(data))throw Error(`ZIP 校验失败：${name}`);
    offset=start+comp;
  }
  return {path:dest,bytes:archive.length,expandedBytes:size,sha256:hash(archive),files:files.map(([name,data])=>({name,bytes:data.length,sha256:hash(data)}))};
}
function pack(){
  fs.mkdirSync('releases',{recursive:true});
  const play=entries('dist').map(file=>[file.slice(5),fs.readFileSync(file)]);
  const sources=['README.md','package.json','package-lock.json','public','src','scripts','tests','workflow/art.md','workflow/art-manifest.json','workflow/prototype.md'].flatMap(entries).sort().map(file=>[file,fs.readFileSync(file)]);
  const artifacts={play:zip('releases/tideglass-play.zip',play),source:zip('releases/tideglass-source.zip',sources)};
  if(artifacts.play.expandedBytes>=10000000||artifacts.play.bytes>10000000)throw Error('试玩包超出预算');
  return artifacts;
}
function extract(zipFile,dest){
  const b=fs.readFileSync(zipFile);let offset=0;
  while(b.readUInt32LE(offset)===0x04034b50){const comp=b.readUInt32LE(offset+18),n=b.readUInt16LE(offset+26),start=offset+30+n,name=b.subarray(offset+30,start).toString();
    const to=path.resolve(dest,name);if(!to.startsWith(path.resolve(dest)+path.sep))throw Error('ZIP 路径越界');
    fs.mkdirSync(path.dirname(to),{recursive:true});fs.writeFileSync(to,z.inflateRawSync(b.subarray(start,start+comp)));offset=start+comp;
  }
}
module.exports={pack,extract};
