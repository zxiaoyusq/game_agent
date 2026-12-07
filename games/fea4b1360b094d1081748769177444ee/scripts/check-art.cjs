/* 美术阶段资源契约检查；绘制接收器不是浏览器或像素截图。 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
const root = path.join(__dirname,'..');
const manifest = JSON.parse(fs.readFileSync(path.join(root,'workflow/art-manifest.json'),'utf8'));
assert.equal(manifest.mode,'procedural');
assert.equal(manifest.assets.length,1);
const entry = manifest.assets[0];
for (const field of ['path','sha256','usage','source']) assert.ok(typeof entry[field]==='string' && entry[field].trim());
const file = path.join(root,entry.path);
assert.equal(createHash('sha256').update(fs.readFileSync(file)).digest('hex'),entry.sha256);

globalThis.Path2D = class {
  constructor(d) { assert.match(d,/^M-?[\d.]+ -?[\d.]+/); assert.doesNotMatch(d,/NaN|undefined|Infinity/); this.d=d; }
};
require(file);
const {catalog, draw, drawYard, loadOverrides}=globalThis.TideglassArt;
const expected = [];
for (const chain of ['glass','wood','plant']) {
  for (let level=1;level<=5;level++) expected.push(`item.${chain}.${level}`);
  expected.push(`supply.${chain}`);
}
for (const area of ['porch','walk','terrace']) {
  expected.push(`yard.${area}.base`);
  for (let step=1;step<=3;step++) expected.push(`yard.${area}.repair.${step}`);
}
for (const effect of ['select','merge','deliver','repair']) expected.push(`fx.${effect}`);
assert.deepEqual(Object.keys(catalog).sort(),[...expected].sort());
assert.deepEqual(entry.visuals.flatMap(group=>group.ids).sort(),[...expected].sort());
for (const group of entry.visuals) for (const id of group.ids) {
  const {width,height,usage}=catalog[id];
  assert.deepEqual([width,height],[group.width,group.height]);
  assert.deepEqual([width,height],id.startsWith('yard.')?[960,540]:[128,128]);
  assert.ok(usage.trim());
}

function record(paint) {
  const ops=[];
  let depth=0;
  const ctx=new Proxy({}, {get(_object,method) {
    return (...args)=>{
      if (method==='save') depth++;
      if (method==='restore') assert.ok(depth-->0);
      for (const arg of args) if (typeof arg==='number') assert.ok(Number.isFinite(arg));
      ops.push([method,...args.map(arg=>arg?.d??arg)]);
    };
  }, set(obj,key,value) { obj[key]=value; ops.push(['style',key,value]); return true; }});
  assert.equal(paint(ctx),true);
  assert.equal(depth,0);
  return ops;
}
const signatures=[];
for(const id of expected) {
  const ops=record(c=>draw(c,id,0,0,48,48));
  assert.ok(ops.some(([op])=>['fill','stroke','fillRect'].includes(op)),id);
  signatures.push(JSON.stringify(ops));
}
assert.equal(new Set(signatures).size,expected.length);
assert.deepEqual(record(c=>draw(c,'item.glass.1',10,20,80,48))[1],['translate',26,20]);
assert.notDeepEqual(record(c=>draw(c,'fx.merge',0,0,48,48,0)),record(c=>draw(c,'fx.merge',0,0,48,48,1)));
for(const area of ['porch','walk','terrace']) for(let n=0;n<=3;n++) {
  const ids=[`yard.${area}.base`,...Array.from({length:n},(_,i)=>`yard.${area}.repair.${i+1}`)];
  assert.deepEqual(record(c=>drawYard(c,area,n,0,0,350,197)),ids.flatMap(id=>record(c=>draw(c,id,0,0,350,197))));
}
assert.equal(draw(null,'not-a-real-id',0,0,48,48),false);
assert.equal(draw(null,'item.glass.1',0,0,0,48),false);
assert.equal(drawYard(null,'porch',4,0,0,350,197),false);

// 用可控载入器核对本地位图覆写接口，不宣称解码了实际图片。
globalThis.Image = class {
  set src(url) {
    queueMicrotask(()=>{
      if (url.includes('missing')) return this.onerror();
      this.naturalWidth=url.includes('wrong')?64:128;
      this.naturalHeight=128;
      this.onload();
    });
  }
};
(async()=>{
  assert.deepEqual(await loadOverrides(),[]);
  const results=await loadOverrides({'item.glass.1':'assets/ok.webp','item.wood.1':'assets/wrong.png','item.plant.1':'assets/missing.png','supply.plant':'https://example.invalid/a.png','bad.id':'assets/ok.webp'});
  assert.deepEqual(results.map(result=>result.reason),['loaded','unexpected-dimensions','image-load-failed','invalid-id-or-path','invalid-id-or-path']);
  assert.ok(record(c=>draw(c,'item.glass.1',0,0,48,48)).some(([op])=>op==='drawImage'));
  for(const id of ['item.wood.1','item.plant.1','supply.plant']) assert.ok(!record(c=>draw(c,id,0,0,48,48)).some(([op])=>op==='drawImage'));
  console.log('美术契约通过：1 个文件哈希、34 个唯一 ID 和独立绘制、12 组庭院叠层、缩放及替换回退。');
})().catch(error=>{ console.error(error); process.exitCode=1; });
