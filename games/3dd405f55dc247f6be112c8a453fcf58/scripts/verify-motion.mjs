// 用法为 node scripts/verify-motion.mjs <完整或精简 H5 目录> <截图和报告目录>。
// 测试仅在回归页中配置独立的存档和炸弹局种子，使用本地 HTTP 服务。
import assert from 'node:assert/strict';
import http from 'node:http';
import {readFile, writeFile, mkdir, access} from 'node:fs/promises';
import {resolve, extname, sep} from 'node:path';
import {chromium} from '../.game-agent/browser/node_modules/playwright/index.mjs';

const [src,dest]=process.argv.slice(2);
if(!src||!dest)throw Error('请提供 H5 目录和输出目录');
const root=resolve(src),output=resolve(dest);
const file=name=>resolve(output,name);
const report={date:new Date().toISOString(),runtime:'Chromium',views:[],errors:[]};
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
import motion from './motion-check.mjs';
const browser=await chromium.launch({args:['--no-sandbox']});
const page=await browser.newPage({viewport:{width:1140,height:760}});
page.on('pageerror',e=>report.errors.push(String(e)));
page.on('console',m=>{if(m.type()==='error')report.errors.push(m.text())});
page.on('response',r=>{if(r.status()>=400)report.errors.push(r.status()+r.url())});
// 只有炸弹回归场景会在测试用虚拟机初始化时固定 Lua 时钟和随机种子，发行代码不变。
await page.route('**/vendor/fengari-web.js',async route=>{
  const body=await readFile(resolve(root,'vendor/fengari-web.js'),'utf8');
  const configure=()=>{
    const save=JSON.parse(localStorage.getItem('savanna-pair-trail:1.37.02:local-v1'))?.data;
    if(save?.options.lvl_col!==2||save.progress[2].current_num!==17)return;
    const {lua,lualib,lauxlib,to_luastring}=globalThis.fengari;
    const open=lualib.luaL_openlibs;
    lualib.luaL_openlibs=L=>{
      open(L);
      const result=lauxlib.luaL_dostring(L,to_luastring('os.time=function() return 1700000000 end; math.randomseed(1)'));
      if(result!==lua.LUA_OK)throw Error('炸弹回归场景初始化失败');
    };
  };
  await route.fulfill({body:body+'\n;('+configure.toString()+')();',contentType:'text/javascript'});
});
report.source='独立动效测试，炸弹关固定 Lua 种子 1 和时钟 1700000000；其余关卡使用原有随机发牌。';
await page.goto(base+'/index.html');
let index=0;
try {
 await motion({page,base,frame:async(kind,label)=>{
   const image=String(++index).padStart(3,'0')+'-'+kind+'.png';
   report.views.push({image,label});
   console.log(image,label);
   await page.screenshot({path:file(image)});
 }});
 assert.equal(report.errors.length,0);
 console.log('完成，动效状态检查全部通过');
} catch (err) {
 report.errors.push(String(err));
 await page.screenshot({path:file('failure.png')});
 console.error(err);process.exitCode=1;
} finally {
 await writeFile(file('motion.json'),JSON.stringify(report,null,2));
 await browser.close();server.close();
}
