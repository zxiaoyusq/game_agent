import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {go,btn,info,until,layout,drag} from '../scripts/v7-browser.mjs';
import {legacyKey,trainingKey} from '../src/r2-save.js';
import {TRIO_TOTAL} from '../src/trio.js';

export async function playChain({page:p,ctx,cdp,url,record,proof,out},full){
  const log={timeline:[],shots:[],status:'running'};
  const persist=()=>writeFile(`${out}/chain.json`,JSON.stringify(log,null,2)+'\n');
  const shot=async name=>{const path=`${out}/chain-${name}.png`;await p.screenshot({path,timeout:10000});log.shots.push(path);await persist();};
  const stamp=name=>log.timeline.push({name,url:p.url(),ms:Math.round(performance.now()),tabs:ctx.pages().length});
  const touch=(type,touchPoints=[])=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
  const at=async(id,n)=>{const b=await p.locator(`#${id}`).boundingBox();return {id:n,x:Math.round(b.x+b.width/2),y:Math.round(b.y+b.height/2)};};
  const ready=()=>p.locator('#lobby-stage[data-renderer="three-170"]').waitFor({timeout:12000});
  const storage=()=>p.evaluate(([v1,v2])=>[localStorage.getItem(v1),localStorage.getItem(v2),Object.entries(sessionStorage)],[legacyKey,trainingKey]);
  await ctx.addInitScript(()=>{
    const log=window.trioTrace={rounds:[],inputs:[],opens:0,combat:[]};
    for(const type of ['pointerdown','pointerup','click'])document.addEventListener(type,e=>{if(e.target.closest('button,a,#move,#aim,#dive'))log.inputs.push({type,target:e.target.closest('button,a,#move,#aim,#dive').id,kind:e.pointerType,trusted:e.isTrusted,tick:+document.querySelector('#app')?.dataset.tick});},true);
    document.addEventListener('chroma-round',e=>log.rounds.push(e.detail),true);
    document.addEventListener('chroma-combat',e=>log.combat.push(e.detail),true);
    addEventListener('DOMContentLoaded',()=>{
      const el=document.querySelector('#debrief');if(!el)return;
      new MutationObserver(list=>{for(const e of list)if(e.oldValue===null)log.opens++;}).observe(el,{attributes:true,attributeFilter:['open'],attributeOldValue:true});
    });
  });
  async function launch(capture){
    await ready();assert.equal(ctx.pages().length,1);if(capture)await shot('lobby');
    await p.locator('#battle').tap();assert(await p.locator('#select').isVisible());
    const locked=p.locator('.mode-card.locked');assert.equal(await locked.count(),2);
    for(const card of await locked.all()){
      assert(await card.isDisabled());const b=await card.boundingBox();await p.touchscreen.tap(b.x+b.width/2,b.y+b.height/2);
      assert(await p.locator('#select').isVisible());
    }
    assert.deepEqual(await storage(),[null,proof,[]]);if(capture)await shot('select');
    await p.locator('#team-brawl').tap();await go(p,'Countdown');stamp('countdown');
    assert.equal(await p.locator('#app').getAttribute('data-entry'),'lobby');assert.equal(ctx.pages().length,1);
    const spawn=await info(p);assert.equal(spawn.tick,0);assert.equal(spawn.clock,'2:54');
    const first=await p.evaluate(()=>window.trioTrace.rounds[0]);assert.equal(first.cars.length,9);
    assert.deepEqual(spawn.scores,first.scores.slice(1));
    for(const [i,k] of ['teal','coral','amber'].entries())assert.equal(await p.locator(`#${k}Crew`).textContent(),`${first.cars.filter(c=>c.team===i+1).length} crew`);
    return {spawn,first};
  }
  try{
    stamp('tutorial-to-lobby');assert.equal(ctx.pages().length,1);
    // Exercise original routes via visible links, not alternate build entry points.
    if(!full){
      await p.getByRole('link',{name:'Original modes'}).tap();await go(p,'Ready');
      await p.getByRole('link',{name:/Breakwater Run/}).tap();await p.waitForURL('**/sea.html');
      await p.locator('#sea[data-phase=playing]').waitFor();
      const m=await at('move',1),z=+(await p.locator('#sea').getAttribute('data-z'));
      await touch('touchStart',[m]);await touch('touchMove',[drag(m,0,-1)]);
      await until(p,z=>+document.querySelector('#sea').dataset.z<z-.08,z);await touch('touchEnd');
      await p.locator('#freeze').tap();await p.locator('#sea[data-phase=paused]').waitFor();assert(await p.locator('#sheet').isVisible());
      await p.getByRole('link',{name:/Mode Select/}).tap();await go(p,'Ready');
      await btn(p,'Duel Trial').tap();await go(p,'Training');await btn(p,'Pause').tap();await go(p,'Paused');await btn(p,'Resume').tap();await go(p,'Training');
      await p.goBack();await p.goForward();await p.reload();await go(p,'Ready');
      await btn(p,'Three-Team Battle').tap();await go(p,'Countdown');assert.equal(await p.locator('#app').getAttribute('data-entry'),null);
      await p.reload();await go(p,'Ready');await p.locator('#lobby-entry').tap();await ready();stamp('original-navigation');
    }
    const {first}=await launch(true);
    log.layout=await layout(p,...record.viewport,false);
    await go(p,'Playing');const started=performance.now();stamp('playing');
    const start=await info(p),m=await at('move',1),a=await at('aim',2);
    await touch('touchStart',[m]);await touch('touchStart',[m,a]);await touch('touchMove',[drag(m,0,-1),drag(a,0,-1)]);
    await until(p,()=>document.querySelector('#ink').value<88&&document.querySelectorAll('.pad[data-held]').length===2);
    assert((await info(p)).z<start.z);await touch('touchEnd');await shot('hud');
    await btn(p,'Pause').tap();await go(p,'Paused');const paused=await info(p);
    await p.waitForTimeout(300);assert.deepEqual(await info(p),paused);log.paused=paused;
    await btn(p,'Resume').tap();await go(p,'Playing');
    if(full){
      await go(p,'Results',290000);log.playMs=Math.round(performance.now()-started);stamp('settled');
      const end=log.end=await info(p);assert.equal(end.tick,5220);assert.equal(end.clock,'0:00');assert(log.playMs>=173000);
      const trace=await p.evaluate(()=>window.trioTrace);await writeFile(`${out}/trio-trace.json`,JSON.stringify(trace,null,2)+'\n');
      const final=log.final=trace.rounds.at(-1);assert.equal(trace.opens,1);assert.equal(trace.rounds.filter(r=>r.result).length,1);
      assert(trace.rounds.every(r=>r.scores.reduce((a,b)=>a+b,0)===TRIO_TOTAL));
      const returned=trace.combat.find(e=>e.type==='return');assert(returned&&trace.combat.some(e=>e.type==='out'&&e.target===returned.target&&returned.tick-e.tick===66));log.combatReturn=returned;
      assert(final.stats[0].pulses>0&&final.stats[0].distance>0);assert.deepEqual(end.scores,final.scores.slice(1));
      assert.equal(await p.locator('#debrief-title').textContent(),final.result.label);
      assert.match(await p.locator('#debrief-reason').textContent(),final.result.winner===null?/tied for first/:/Most territory/);
      assert(await p.locator('#panel').isHidden());assert.match(await p.locator('.debrief-rewards').textContent(),/Pending rules/);
      log.rendered=await p.locator('.debrief-team').evaluateAll(els=>els.map(el=>({team:+el.dataset.team,title:el.querySelector('h2').firstChild.textContent,score:parseInt(el.querySelector('.debrief-score').textContent),players:[...el.querySelectorAll('li')].map(li=>({slot:+li.dataset.slot,name:li.firstChild.textContent,painted:+li.lastChild.textContent}))})));
      assert.equal(new Set(log.rendered.flatMap(t=>t.players.map(p=>p.slot))).size,9);
      for(const t of log.rendered){
        assert.equal(t.score,final.scores[t.team]);assert(t.title.startsWith(`#${1+log.rendered.filter(q=>q.score>t.score).length} `));
        for(const b of t.players){assert.equal(final.cars[b.slot].team,t.team);assert.equal(final.stats[b.slot].painted,b.painted);assert(b.name.startsWith(`#${1+t.players.filter(a=>a.painted>b.painted).length} `));}
      }
      const fit=()=>p.evaluate(()=>[...document.querySelectorAll('.debrief-team li')].every(row=>{
        const [name,value]=row.children,a=name.getBoundingClientRect(),b=value.getBoundingClientRect(),r=row.getBoundingClientRect();
        const range=document.createRange();range.selectNodeContents(name);const nr=range.getBoundingClientRect();
        range.selectNodeContents(value);const vr=range.getBoundingClientRect();
        return a.right<=b.left&&vr.right<=r.right+.5&&nr.right<=a.right+.5&&Math.abs(nr.height-vr.height)<1&&name.scrollWidth<=name.clientWidth;
      }));
      assert(await fit(),'390px result labels and scores fit');await shot('results');
      await p.setViewportSize({width:360,height:640});assert(await fit(),'360px result labels and scores fit');await shot('results-360-layout');
      await p.setViewportSize({width:390,height:844});await p.keyboard.press('Escape');assert(await p.locator('#debrief').isVisible());
      await p.getByRole('link',{name:'Return to Lobby',exact:true}).tap();await p.waitForURL('**/reference-lobby.html');await ready();stamp('returned');await shot('return');
      const {first:next}=await launch(false);assert.deepEqual(next,first);stamp('restarted');await shot('restart');
    }
    assert.deepEqual(await storage(),[null,proof,[]]);log.status='passed';
  }catch(error){log.status='failed';log.error=error.stack;await shot('failure').catch(()=>{});throw error;}
  finally{await persist();}
}
