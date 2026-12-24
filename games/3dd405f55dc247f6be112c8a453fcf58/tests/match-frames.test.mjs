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
        const line=image.src.endsWith('/terrain.webp')&&args.length===8&&args[0]===0&&args[1]===288&&this.globalAlpha>=.9;
        const dust=image.src.endsWith('/dust.webp');
        const key=line?'line':dust?'burst':null;
        if(key && !(key in frames)){
          // 粒子直接用目标矩形定位，连线在局部原点绘制；两者都换算到实际像素。
          const center=this.getTransform().transformPoint(dust?{x:args[0]+args[2]/2,y:args[1]+args[3]/2}:{x:0,y:0});
          const x=Math.round(center.x),y=Math.round(center.y),alpha=this.globalAlpha;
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
    assert.ok(frames.burst.pixel[3]>0,'粒子中心应位于可见的棋盘上');
    assert.ok(frames.line.pixel[0]>=175&&frames.line.pixel[1]>=105,'connection midpoint must show the warm line on the rendered canvas');
    await page.waitForFunction(()=>window.trailReadout().state.moves===1);
    assert.equal(await page.evaluate(()=>window.trailReadout().state.board.filter(c=>c.tile).length),16);
    await page.screenshot({path:fileURLToPath(new URL('after.png',out))});

    await t.test('同一帧连续配对后可立即选中下一张，旧动画结束不会重置选中或重复计分',async()=>{
      // 不插入定时等待，在同一次页面事件里完成两对，再选中第五张。
      const rapid=await page.evaluate(()=>{
        const read=()=>window.trailReadout();
        const target=id=>document.querySelector('[data-tile-id="'+id+'"]');
        const first=read();
        const result={before:first.state.moves,steps:[]};
        for(let i=0;i<2;i++){
          const current=read();
          const pair=current.state.hint??current.pairs[0];
          if(!pair)break;
          const [a,b]=pair;
          target(a).click();
          const selected=read().state.selected;
          target(b).click();
          result.steps.push({selected:selected===a,removed:!target(a)&&!target(b)});
        }
        const next=read();
        const id=next.pairs[0]?.[0];
        if(id!=null)target(id).click();
        const end=read();
        return {...result,id,selected:end.state.selected,pressed:target(id)?.getAttribute('aria-pressed'),
          moves:end.state.moves,score:end.state.score,completed:end.completedMoves};
      });
      assert.deepEqual(rapid.steps,Array(2).fill({selected:true,removed:true}));
      assert.ok(rapid.id!=null);
      assert.equal(rapid.selected,rapid.id);
      assert.equal(rapid.pressed,'true');
      assert.equal(rapid.moves,rapid.before+2);
      assert.equal(rapid.completed,rapid.moves);
      // 验证在粒子和加分动画自然结束后，刚才的选择依然存在。
      await page.waitForTimeout(1450);
      const settled=await page.evaluate(()=>window.trailReadout());
      assert.equal(settled.state.selected,rapid.id);
      assert.equal(settled.state.moves,rapid.moves);
      assert.equal(settled.state.score,rapid.score);
      assert.equal(settled.completedMoves,rapid.completed);
      await page.locator('[data-tile-id="'+rapid.id+'"]').tap();
      assert.equal(await page.evaluate(()=>window.trailReadout().state.selected),undefined);
    });
  } finally {await browser.close();}
});
