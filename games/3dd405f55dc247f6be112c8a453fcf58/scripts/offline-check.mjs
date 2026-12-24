import {chromium} from '../.game-agent/browser/node_modules/playwright/index.mjs';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
// 禁止网络访问，直接从磁盘打开成品并通过触控界面完成一次真实消除和暂停恢复。
const html=pathToFileURL(resolve(process.argv[2])).href;
const browser=await chromium.launch({args:['--no-sandbox']});
const report={errors:[],external:[],views:[],browser:browser.version()};
try {
 for(const [width,height] of [[1280,800],[390,844],[844,390]]){
  const page=await browser.newPage({offline:true,viewport:{width,height},hasTouch:true,isMobile:width<900});
  page.on('pageerror',e=>report.errors.push(String(e)));
  page.on('console',m=>{if(m.type()==='error')report.errors.push(m.text())});
  page.on('request',r=>{if(!/^(blob:|data:)/.test(r.url())&&r.url()!==html)report.external.push(r.url())});
  await page.goto(html);
  await page.locator('#start-level').tap();
  await page.waitForFunction(()=>window.trailReadout?.().motion.lesson===1);
  const pair=await page.evaluate(()=>window.trailReadout().state.hint);
  for(const id of pair)await page.locator('[data-tile-id="'+id+'"]').tap();
  await page.waitForFunction(()=>window.trailReadout().state.moves===1&&window.trailReadout().pairs.length>0);
  await page.locator('#pause-button').tap();
  await page.waitForSelector('#resume-level');
  await page.locator('#resume-level').tap();
  const state=await page.evaluate(()=>{
    const r=window.trailReadout();
    return {layout:r.state.layout,moves:r.state.moves,tiles:r.state.board.filter(c=>c.tile).length,modal:r.modal,save:!!localStorage.getItem('savanna-pair-trail:1.37.02:local-v1')};
  });
  assert.equal(state.tiles,16);
  assert.equal(state.save,true);
  assert.equal(state.modal,null);
  report.views.push({width,height,...state});
  await page.close();
 }
 assert.deepEqual(report.errors,[]);
 assert.deepEqual(report.external,[]);
 report.ok=true;
} finally {
 await browser.close();
 await writeFile('offline-check.json',JSON.stringify(report,null,2));
 console.log(JSON.stringify(report));
}
