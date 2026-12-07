import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {deflateRawSync,inflateRawSync} from 'node:zlib';
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
fs.mkdirSync('evidence',{recursive:true});
const expected={
'reference-inputs/js/index.js':'2be56b23e5f6e7736658380220b010f822570782d6a413acc82d8e32e301ed35',
'reference-inputs/js/dependencies.bundle.js':'4ff6eee78cff1e4f06a4560320167bf17ec1d7a40a5268556f0a10d673d681e4',
'reference-inputs/index.html':'39e788a059e2cad6ede182ebabbdef770aa47c39f7c5d2cb94c21a3a963d477e',
'reference-inputs/game.html':'11db21f1717f55be34b65a298031bdcaf70e85df8025da4bd75a80df8097aea0',
'reference-inputs/js/boot.js':'3b4f7afca494cd2cabe4a608055e3a1e814e23b20c95b641cabf5c309f9d9b3e',
'reference-inputs/poki-sdk-core-v2.234.2.js':'173829b2b5cdca5da416389bee476a860249f9c4ff2772baa5ec56fe2fde170d'};
const checks=[],commands=[];
function check(name,fn){fn();checks.push({name,status:'PASS'});}
try{
check('原始研究文本SHA256',()=>{for(const[f,h]of Object.entries(expected))assert.equal(sha(fs.readFileSync(f)),h,f);});
for(const s of ['scan-cold-start','decode-static','collect-chain','slice-evidence','deep-slices','final-probe','owner-probe','targeted-evidence','deliver-analysis']){
const command='node scripts/'+s+'.mjs',r=spawnSync(process.execPath,['scripts/'+s+'.mjs'],{encoding:'utf8',timeout:120000});commands.push({command,exit_code:r.status,stdout:r.stdout,stderr:r.stderr});assert.equal(r.status,0,command+' '+r.stderr);
}
check('分析后原文本未改写',()=>{for(const[f,h]of Object.entries(expected))assert.equal(sha(fs.readFileSync(f)),h);});
const d=fs.readFileSync('reference-inputs/js/dependencies.bundle.js','utf8'),i=fs.readFileSync('evidence/index.folded.txt','utf8');
check('Webpack入口305等待chunk0',()=>assert.ok(i.includes("_0x43f2e0['push']([0x131,0x0])")));
check('Pixi真实版本5.3.10',()=>assert.ok(d.includes('Qi="5.3.10"')));
check('GB内部压缩与量化机制',()=>{assert.ok(d.includes('new Uint16Array(n.inflate(t).buffer)'));assert.ok(d.includes('/65535*o[e].size+o[e].min'));assert.ok(d.includes('FLOAT32_COMPRESSED:3,UINT16_COMPRESSED:4'));});
check('Promise缓存与吞异常原文',()=>assert.ok(d.includes('l[t]=yield u[t]}catch(t){}')));
check('主动纹理上传init默认覆盖false',()=>assert.ok(d.includes('this._uploadTexturesOnLoad=null!==(e=t.uploadTexturesOnLoad)&&void 0!==e&&e')));
check('ResourcePlugin未转发额外重试选项',()=>{const a=d.indexOf('class ResourcePlugin'),b=d.indexOf('backgroundLoad',a),s=d.slice(a,b);assert.ok(a>0);assert.ok(!s.includes('extraLoadAttempts'));});
check('静态轮转匹配',()=>assert.equal(JSON.parse(fs.readFileSync('evidence/string-map.json')).rotations,220));
const dep=JSON.parse(fs.readFileSync('cold_start_dependencies.json'));
check('依赖图无悬空节点',()=>{const ids=new Set(dep.nodes.map(n=>n.id));assert.equal(ids.size,dep.nodes.length);for(const e of dep.edges){assert.ok(ids.has(e.from));assert.ok(ids.has(e.to));}});
check('CSV与JSON数量一致',()=>assert.equal(fs.readFileSync('cold_start_dependencies.csv','utf8').trim().split('\n').length,dep.nodes.length+1));
check('报告与未知清单非空',()=>{for(const f of ['08_cold_start_chain.md','unknowns-ledger.md','README_ANALYSIS.md','workflow/prototype.md'])assert.ok(fs.statSync(f).size>600);});
check('实际浏览器探测结果未伪装成功',()=>{const r=JSON.parse(fs.readFileSync('evidence/runtime-probe.json'));assert.ok(r.playwright);assert.notEqual(r.chromium,'launched');});
const result={attempt:2,status:'PASS',scope:'纯静态分析脚本、输入哈希与交付结构；非浏览器/宿主/真机验收',validated_at:new Date().toISOString(),commands,checks,input_hashes:expected,runtime_status:'BLOCKED：本轮未安装Playwright，未启动Chromium',gb_status:'BLOCKED：工具拒绝.gb提取',npm_build_test_check:'NOT_APPLICABLE：本轮prototype原包分析，不生成游戏工程'};
fs.writeFileSync('evidence/analysis-validation.json',JSON.stringify(result,null,2));
// 使用自编ZIP归档逻辑，仅封装分析交付，不执行参考游戏或修改dist。
const files=[];function walk(dir){for(const n of fs.readdirSync(dir).sort()){const f=path.posix.join(dir,n);if(fs.statSync(f).isDirectory())walk(f);else if(!f.endsWith('release-verification.json'))files.push(f);}}
for(const f of ['README_ANALYSIS.md','08_cold_start_chain.md','unknowns-ledger.md','cold_start_dependencies.json','cold_start_dependencies.csv'])files.push(f);
for(const dir of ['evidence','scripts','reference-inputs','workflow'])walk(dir);
const table=Array.from({length:256},(_,n)=>{let c=n;for(let j=0;j<8;j++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0;});
const crc=b=>{let c=0xffffffff;for(const n of b)c=table[(c^n)&255]^(c>>>8);return (c^0xffffffff)>>>0;};
const local=[],central=[],manifest=[];let offset=0;
for(const f of files){const b=fs.readFileSync(f),name=Buffer.from(f),z=deflateRawSync(b),h=Buffer.alloc(30),c=Buffer.alloc(46),sum=crc(b);
h.writeUInt32LE(0x04034b50);h.writeUInt16LE(20,4);h.writeUInt16LE(0x800,6);h.writeUInt16LE(8,8);h.writeUInt32LE(sum,14);h.writeUInt32LE(z.length,18);h.writeUInt32LE(b.length,22);h.writeUInt16LE(name.length,26);
c.writeUInt32LE(0x02014b50);c.writeUInt16LE(20,4);c.writeUInt16LE(20,6);c.writeUInt16LE(0x800,8);c.writeUInt16LE(8,10);c.writeUInt32LE(sum,16);c.writeUInt32LE(z.length,20);c.writeUInt32LE(b.length,24);c.writeUInt16LE(name.length,28);c.writeUInt32LE(offset,42);
local.push(h,name,z);central.push(c,name);manifest.push({path:f,size:b.length,sha256:sha(b),offset,compressed_size:z.length});offset+=h.length+name.length+z.length;
}
const cent=Buffer.concat(central),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(files.length,8);end.writeUInt16LE(files.length,10);end.writeUInt32LE(cent.length,12);end.writeUInt32LE(offset,16);
const zip=Buffer.concat([...local,cent,end]);fs.mkdirSync('releases',{recursive:true});const release='releases/Subway_Surfers_Bali_88788_cold_start_analysis.zip';fs.writeFileSync(release,zip);
const actual=fs.readFileSync(release);for(const m of manifest){const at=m.offset,n=actual.readUInt16LE(at+26),start=at+30+n,data=inflateRawSync(actual.subarray(start,start+m.compressed_size));assert.equal(sha(data),m.sha256);assert.equal(data.length,m.size);assert.equal(actual.readUInt32LE(at+14),crc(data));}
assert.equal(actual.readUInt32LE(actual.length-22),0x06054b50);assert.equal(actual.readUInt16LE(actual.length-12),files.length);
fs.writeFileSync('evidence/release-verification.json',JSON.stringify({attempt:2,status:'PASS',scope:'分析ZIP全部条目回读inflate/CRC/SHA256核验，非游戏发布',release,bytes:actual.length,sha256:sha(actual),entries:manifest.length,uncompressed_bytes:manifest.reduce((n,m)=>n+m.size,0),files:manifest},null,2));
console.log('本轮静态核验PASS：'+checks.length+'项、'+commands.length+'脚本；分析ZIP回读PASS：'+files.length+'项，'+actual.length+'字节。浏览器/GB实测受限。');
}catch(e){fs.writeFileSync('evidence/analysis-validation.json',JSON.stringify({attempt:2,status:'FAIL',error:String(e),commands,checks},null,2));console.error('分析核验失败：'+e);process.exitCode=1;}
