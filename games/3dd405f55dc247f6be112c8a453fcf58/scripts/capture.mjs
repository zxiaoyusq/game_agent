/**
 * 在真实 Chromium 页面中按顺序点击教学、第一关、宝箱、图鉴、第二关。
 * 页面唯一的调试接口 trailReadout 只读，脚本不覆盖游戏代码、不改动画时间。
 * 用法为 node capture.mjs H5静态目录 输出目录 [--reuse 存档.json] [--advanced] [--no-video]
 */
import assert from 'node:assert/strict';
import http from 'node:http';
import {readFile, writeFile, mkdir, access, stat} from 'node:fs/promises';
import {resolve, extname, sep} from 'node:path';
import {execFileSync} from 'node:child_process';
import {chromium} from '../.game-agent/browser/node_modules/playwright/index.mjs';

const [src, dest, ...args] = process.argv.slice(2);
if (!src || !dest) throw Error('需要 H5 静态目录和输出目录');
const root = resolve(src), output = resolve(dest);
const file = name => resolve(output, name);
const reuse = args.includes('--reuse') ? args[args.indexOf('--reuse') + 1] : null;
const video = !args.includes('--no-video');
const desktop = {width:1536, height:1024};
const report = {
  root, date:new Date().toISOString(),
  source:reuse ? '重用真实通关存档 ' + resolve(reuse) : '全新存档，从教学开始实际点击通关',
  runtime:'无头 Chromium，手机视口模拟触屏', views:[], errors:[], warnings:[]
};
await access(resolve(root,'index.html'));
await mkdir(output,{recursive:true});

// 使用临时本地端口，限制页面资源的读取范围，兼容浏览器为音频发起的分段请求。
const types = {'.html':'text/html','.css':'text/css','.mjs':'text/javascript','.js':'text/javascript',
  '.webp':'image/webp','.png':'image/png','.svg':'image/svg+xml','.jpg':'image/jpeg','.json':'application/json',
  '.ogg':'audio/ogg','.mp3':'audio/mpeg','.woff2':'font/woff2','.wasm':'application/wasm'};
const server = http.createServer(async (req, res) => {
  try {
    const path = resolve(root, '.'+decodeURIComponent(new URL(req.url,'http://localhost').pathname));
    if (!path.startsWith(root+sep)) return res.writeHead(403).end();
    let bytes = await readFile(path);
    const headers = {'Content-Type':types[extname(path)] || 'application/octet-stream', 'Accept-Ranges':'bytes'};
    const range = req.headers.range?.match(/^bytes=(\d+)-(\d*)$/);
    if (range) {
      const start = Number(range[1]), end = Math.min(Number(range[2] || Infinity), bytes.length-1);
      if (end < start) return res.writeHead(416).end();
      headers['Content-Range'] = 'bytes '+start+'-'+end+'/'+bytes.length;
      bytes = bytes.subarray(start,end+1);
    }
    res.writeHead(range ? 206 : 200, headers).end(bytes);
  } catch {res.writeHead(404).end();}
});
await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
const base = 'http://127.0.0.1:'+server.address().port;
const tiles = data => data.state.board.flatMap(c => c.tile ? [c.tile] : []);
const describe = data => ({
  layout:data.state.layout, moves:data.state.moves, remaining:tiles(data).length,
  animals:tiles(data).filter(t=>t.lvl>0).length, conveyorCells:data.state.board.filter(c=>c.cell>=7).length,
  visibleArrows:data.state.board.filter(c=>c.cell>=3&&!c.tile).length,
  frames:[...new Set(tiles(data).map(t=>t.frame))], score:data.state.score, status:data.state.status
});
let browser, current;

async function openView(name, viewport, touch=false, save=null) {
  const view = {name,viewport,touch,images:[],levels:[],moves:[],assets:[]};
  report.views.push(view);
  // 本地测试端口每轮不同。重放存档时仅更新所属来源，游戏存档数据保持原样。
  const storageState = save && {cookies:[],origins:[{origin:base,localStorage:save.origins[0].localStorage}]};
  const context = await browser.newContext({viewport,deviceScaleFactor:touch?2:1,isMobile:touch,hasTouch:touch,
    storageState:storageState || undefined,locale:'en-US'});
  const page = current = await context.newPage();
  page.setDefaultTimeout(14000);
  const error = text => report.errors.push(name+' '+text);
  page.on('pageerror',e=>error(e.stack || e.message));
  page.on('console',m=>{
    if (m.type()==='error') error(m.text());
    if (m.type()==='warning') report.warnings.push(name+' '+m.text());
  });
  page.on('response',r=>{
    const path = r.url().replace(base+'/','');
    if (r.status()>=400) error(r.status()+' '+path);
    else if (!view.assets.includes(path)) view.assets.push(path);
  });
  page.on('requestfailed',r=>{
    if (r.resourceType()==='media' && r.failure()?.errorText==='net::ERR_ABORTED') return;
    error(r.url()+' '+r.failure()?.errorText);
  });
  await context.route('**/*',route=>{
    if (route.request().url().startsWith(base+'/')) return route.continue();
    error('请求站外地址 '+route.request().url());
    return route.abort();
  });
  const read = () => page.evaluate(()=>window.trailReadout());
  const wait = (f,arg) => page.waitForFunction(f,arg);
  const sleep = ms => page.waitForTimeout(ms);
  const click = selector => touch ? page.locator(selector).tap() : page.locator(selector).click();
  const shot = async (label, target=page) => {
    const image = label+'.png';
    await target.screenshot({path:file(image)});
    view.images.push(image);
  };
  const ready = async () => {
    for (let n=0;n<8;n++) {
      await wait(()=>{const r=window.trailReadout();return r.pairs.length||['won','blocked','gift','bomb','timeout'].includes(r.modal);});
      const r = await read();
      if (r.modal==='gift') await click('#ack-booster');
      else if (r.modal==='blocked') await click('#shuffle-board');
      else if (!r.modal || r.modal==='won') return r;
      else throw Error('出现意外弹窗 '+r.modal);
    }
    throw Error('连续多次洗牌仍无法配对');
  };
  const start = async (col, expected, count) => {
    if (col) await click('#region-'+col);
    await click('#start-level');
    const data = await ready();
    assert.equal(data.state.layout,expected);
    if (count) assert.equal(tiles(data).length,count);
    const stage = await page.locator('#stage').boundingBox();
    assert.ok(stage && stage.x>=-0.5 && stage.y>=-0.5 && stage.x+stage.width<=viewport.width+0.5 &&
      stage.y+stage.height<=viewport.height+0.5,'棋盘超出视口 '+JSON.stringify(stage));
    view.levels.push({...describe(data),stage});
    console.log(name+' 进入 '+expected+'，共 '+tiles(data).length+' 张牌');
    return data;
  };
  const match = async (data, index=0) => {
    // 教学按白手指示操作。录像选游戏给出的有效配对中距离较远的一对，便于展示连线。
    const byId = new Map(tiles(data).map(t=>[t.id,t]));
    const distance = ([a,b]) => Math.abs(byId.get(a).x-byId.get(b).x)+Math.abs(byId.get(a).y-byId.get(b).y);
    const pair = data.state.hint?.length===2 ? data.state.hint :
      index ? data.pairs.sort((a,b)=>distance(b)-distance(a))[0] : data.pairs[0];
    const [a,b] = pair;
    await click('[data-tile-id="'+a+'"]');
    assert.equal((await read()).state.selected,a,'未选中第一张牌');
    if (index) await sleep(250);
    await click('[data-tile-id="'+b+'"]');
    // 消除阶段只有约 0.2 秒，分不同步采集连线、粒子和位移动画，避免前一张 PNG 编码延迟。
    if (index===1) await shot('level-2-link');
    if (index===2 || index===5) {
      await sleep(index===2 ? 105 : 165);
      await shot(index===2 ? 'level-2-burst' : 'level-2-burst-5');
    }
    if (index===3 || index===6) await shot('level-2-link-'+index);
    const attrs = await page.locator('#targets').evaluate(t=>({segments:Number(t.dataset.segments),effect:t.dataset.lastEffect}));
    assert.equal(attrs.effect,'match');
    assert.ok(attrs.segments>=1 && attrs.segments<=3);
    await wait(n=>window.trailReadout().state.moves===n,data.state.moves+1);
    const updated = await read();
    assert.equal(tiles(updated).length,tiles(data).length-2);
    view.moves.push({layout:data.state.layout,number:updated.state.moves,pair,distance:distance(pair),...attrs,
      drift:updated.motion.drift,wrap:updated.motion.wrap,remaining:tiles(updated).length});
  };
  const clear = async (count,label) => {
    for (let n=0;n<=count;n++) {
      const data = await ready();
      if (data.modal==='won') {
        assert.equal(data.state.moves,count);
        assert.equal(data.state.status,'won');
        if (label==='level-1') assert.ok(data.state.score>0);
        view.levels.push(describe(data));
        await sleep(450);
        await shot(label+'-result');
        await click('#claim-level');
        await page.locator('#lobby').waitFor();
        console.log('通关 '+data.state.layout+'，消除 '+count+' 对');
        return;
      }
      await match(data);
    }
    throw Error('没有按预期通关 '+label);
  };
  await page.goto(base+'/index.html');
  await page.locator(save ? '#lobby' : '#start-level').waitFor();
  return {context,page,view,read,wait,sleep,click,shot,ready,start,match,clear};
}

// 真实操作获得奖励和动物牌，不插入素材，不改钱包或抽取结果。
async function unlock(d) {
  const {page,context,view,read,wait,sleep,click,shot,start,match,clear} = d;
  await sleep(450);
  await shot('entry');
  await start(0,'00_01_01',18);
  for (const step of [1,2,3]) {
    await wait(n=>window.trailReadout().motion.lesson===n,step);
    await sleep(690);
    const r = await read();
    assert.equal(r.motion.examples,step);
    assert.equal(r.state.target,r.state.hint[0]);
    await shot('tutorial-'+step);
    if (step===3) await shot('tutorial-3-board',page.locator('#stage'));
    await match(r);
  }
  assert.equal((await read()).motion.lessonDone,true);
  await clear(9,'tutorial');
  assert.equal((await read()).profile.tutorial,true);
  await sleep(500);
  await shot('map');
  await start(1,'01_01_01',40);
  await sleep(550);
  await shot('level-1');
  await clear(20,'level-1');
  const saved = (await read()).profile;
  assert.equal(saved.progress[1].current_num,2);
  await page.reload();
  await page.locator('#lobby').waitFor();
  assert.deepEqual((await read()).profile.progress,saved.progress);
  assert.deepEqual((await read()).profile.wallet,saved.wallet);
  await click('#chest-button');
  for (let i=saved.wallet.chest_slots[0].locks;i>0;i--) await click('#chest-action');
  await click('#chest-action');
  await page.locator('.prizes').waitFor();
  await sleep(550);
  await shot('chest');
  if (await page.locator('#purchase-chest').isEnabled()) {
    await click('#purchase-chest');
    await page.locator('.prizes').waitFor();
  }
  await click('#close-chest');
  await click('#collection-button');
  const free = page.locator('.card-new:not(:disabled)');
  assert.ok(await free.count(),'宝箱未获得免费卡片');
  for (let n=0;n<12 && await free.count();n++) {
    await free.first().click();
    if (!n) {
      await page.locator('#ack-tips').waitFor();
      await click('#ack-tips');
    }
  }
  await sleep(480);
  await shot('journal');
  await click('#close-modal');
  view.cards = (await read()).profile.cards.filter(c=>c.col===1 && c.lvl>0).map(c=>c.frame);
  assert.ok(view.cards.length);
  console.log('实际获得并升级 '+view.cards.length+' 种动物卡');
  return context.storageState({path:file('level-2-save.json')});
}

// 独立测试档仅用于检查后续复杂棋盘。与正式录像、真实通关存档完全分离。
async function advanced(save,col,num) {
  const testSave = structuredClone(save);
  const item = testSave.origins[0].localStorage.find(v=>v.name==='savanna-pair-trail:1.37.02:local-v1');
  const saveData = JSON.parse(item.value);
  saveData.data.options.lvl_col=col;
  Object.assign(saveData.data.progress[col],{current_num:num,amount_lvl:num-1});
  for(let i=1;i<col;i++) for (const c of saveData.data.collection[i]) c.lvl=1;
  item.value = JSON.stringify(saveData);
  const layout = String(col).padStart(2,'0')+'_'+String(num).padStart(2,'0')+'_01';
  const label = 'test-save-'+layout;
  const d = await openView(label,desktop,false,testSave);
  d.view.note='单独的测试存档，仿照项目 motion-check 脚本调整关卡进度，仅用于画面检查';
  await d.start(col,layout);
  await d.sleep(700);
  await d.shot(label);
  await d.context.close();
}

async function capture() {
  const initial = reuse ? JSON.parse(await readFile(resolve(reuse),'utf8')) : null;
  const d = await openView('桌面',desktop,false,initial);
  const save = initial || await unlock(d);
  const level = await d.start(1,'01_02_01',52);
  assert.ok(describe(level).conveyorCells>0);
  assert.equal(describe(level).visibleArrows,8);
  await d.sleep(620);
  await d.shot('level-2');
  await d.shot('level-2-board',d.page.locator('#stage'));
  if (video) await d.page.screencast.start({path:file('gameplay.webm'),size:desktop,quality:94});
  await d.sleep(980);
  for (let i=1;i<=8;i++) {
    await d.match(await d.ready(),i);
    await d.ready();
    await d.sleep(440);
  }
  await d.sleep(650);
  if (video) await d.page.screencast.stop();
  await d.shot('level-2-after');
  assert.ok(d.view.moves.some(m=>m.layout==='01_02_01' && m.drift>0),'未观测到传送带位移');
  await d.context.close();
  for (const [name,width,height] of [['phone-landscape',844,390],['phone-portrait',390,844]]) {
    const m = await openView(name,{width,height},true,save);
    const r = await m.start(1,'01_02_01',52);
    await m.sleep(660);
    await m.shot(name);
    await m.match(r);
    await m.ready();
    await m.context.close();
  }
  if (args.includes('--advanced')) {
    await advanced(save,2,17);
    await advanced(save,3,5);
  }
  if (video) {
    const ffmpeg = process.env.FFMPEG || 'ffmpeg';
    execFileSync(ffmpeg,['-loglevel','error','-y','-i',file('gameplay.webm'),'-c:v','libx264','-preset','fast',
      '-threads','4','-crf','18','-pix_fmt','yuv420p','-movflags','+faststart','-an',file('gameplay.mp4')]);
    report.video = {name:'gameplay.mp4',bytes:(await stat(file('gameplay.mp4'))).size,
      note:'第二关实际连续消除八对，Chromium 原生录屏无声，未改变播放速度'};
  }
  assert.equal(report.errors.length,0,report.errors.join('\n'));
}

try {
  browser = await chromium.launch({args:['--no-sandbox','--disable-dev-shm-usage']});
  report.browser = browser.version();
  await capture();
  report.ok=true;
  console.log('实录完成，错误 '+report.errors.length+'，警告 '+report.warnings.length+'，输出 '+output);
} catch (e) {
  report.ok=false;
  report.failure=e.stack;
  if (current && !current.isClosed()) {
    await current.screenshot({path:file('failure.png'),timeout:2500}).catch(()=>{});
    report.atFailure = await current.evaluate(()=>window.trailReadout?.()).catch(()=>null);
  }
  console.error('验证失败',e,report.errors);
  process.exitCode=1;
} finally {
  if (browser) await browser.close();
  server.close();
  await writeFile(file('report.json'),JSON.stringify(report,null,2));
}
