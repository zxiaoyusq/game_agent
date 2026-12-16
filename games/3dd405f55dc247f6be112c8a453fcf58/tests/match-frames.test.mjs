import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {readFile, mkdir, writeFile} from 'node:fs/promises';
import {extname, resolve, sep} from 'node:path';
import {fileURLToPath} from 'node:url';

test('diagnostic: capture real tutorial connection before the screenshot can miss it', async t=>{
  const {chromium}=await import('../.game-agent/browser/node_modules/playwright/index.mjs');
  const root=fileURLToPath(new URL('../.game-agent/build/',import.meta.url));
  const out=new URL('../evidence/match-click/',import.meta.url);
  const types={'.html':'text/html','.mjs':'text/javascript','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp'};
  const server=http.createServer(async(req,res)=>{
    const file=resolve(root,'.'+new URL(req.url,'http://localhost').pathname);
    if(!file.startsWith(root.endsWith(sep)?root:root+sep)){res.writeHead(404).end();return;}
    try {const body=await readFile(file);res.writeHead(200,{'Content-Type':types[extname(file)]??'application/octet-stream'}).end(body);}
    catch {res.writeHead(404).end();}
  });
  await new Promise(done=>server.listen(0,'127.0.0.1',done));
  t.after(()=>new Promise(done=>server.close(done)));
  const base=`http://127.0.0.1:${server.address().port}`;
  const browser=await chromium.launch({args:['--no-sandbox']});
  try {
    await mkdir(out,{recursive:true});
    const view={width:390,height:844};
    const page=await browser.newPage({viewport:view,isMobile:true,hasTouch:true});
    await page.route('**/*',r=>r.request().url().startsWith(base+'/')?r.continue():r.abort());
    await page.addInitScript(()=>{
      const frames={};window.captureMatch=frames;
      const proto=CanvasRenderingContext2D.prototype, original=proto.drawImage;
      proto.drawImage=function(image,...args){
        const result=original.call(this,image,...args);
        if(this.canvas.id!=='board'||!window.captureArmed||!(image instanceof HTMLImageElement))return result;
        const line=image.src.endsWith('/terrain.svg')&&args.length===8&&args[0]===0&&args[1]===200&&this.globalAlpha>=.9;
        const dust=image.src.endsWith('/dust.svg');
        const key=line?'line':dust?'burst':null;
        if(key && !(key in frames)){
          const m=this.getTransform();const x=Math.round(m.e),y=Math.round(m.f),alpha=this.globalAlpha;
          frames[key]=null;
          queueMicrotask(()=>{
            const pixel=[...this.getImageData(x,y,1,1).data];
            frames[key]={alpha,x,y,pixel,image:this.canvas.toDataURL()};
          });
        }
        return result;
      };
    });
    await page.goto(base+'/index.html');
    await page.locator('#start-level').tap();
    await page.waitForFunction(()=>window.trailReadout?.().motion.lesson===1);
    const [a,b]=await page.evaluate(()=>window.trailReadout().state.hint);
    assert.equal(await page.locator(`[data-tile-id="${a}"]`).count(),1);
    await page.locator(`[data-tile-id="${a}"]`).tap();
    assert.equal(await page.evaluate(()=>window.trailReadout().state.selected),a);
    await page.screenshot({path:fileURLToPath(new URL('before.png',out))});
    await page.evaluate(()=>{window.captureArmed=true;});
    await page.locator(`[data-tile-id="${b}"]`).tap();
    await page.waitForFunction(()=>window.captureMatch.line && window.captureMatch.burst);
    const frames=await page.evaluate(()=>window.captureMatch);
    for(const [kind,{image,...frame}] of Object.entries(frames)){
      await writeFile(new URL(`${kind}.png`,out),Buffer.from(image.split(',')[1],'base64'));
      t.diagnostic(JSON.stringify({kind,...frame}));
    }
    assert.ok(frames.line.pixel[0]>=175&&frames.line.pixel[1]>=105,'connection midpoint must show the warm line on the rendered canvas');
    await page.waitForFunction(()=>window.trailReadout().state.moves===1);
    assert.equal(await page.evaluate(()=>window.trailReadout().state.board.filter(c=>c.tile).length),16);
    await page.screenshot({path:fileURLToPath(new URL('after.png',out))});
  } finally {await browser.close();}
});
