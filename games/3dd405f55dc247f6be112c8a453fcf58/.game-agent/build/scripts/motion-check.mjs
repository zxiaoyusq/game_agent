const fail=message=>{throw new Error(message);};
const assert={fail,ok:(v,m='Expected truthy value')=>{if(!v)fail(m);},
  equal:(a,b)=>{if(a!==b)fail(`Expected ${b}, received ${a}`);},
  notEqual:(a,b,m)=>{if(a===b)fail(m??`Unexpected ${a}`);},
  deepEqual:(a,b)=>{if(JSON.stringify(a)!==JSON.stringify(b))fail(`Expected ${JSON.stringify(b)}, received ${JSON.stringify(a)}`);}};

const KEY='savanna-pair-trail:1.37.02:local-v1';
export default async ({page,base,frame})=>{
  const read=()=>page.evaluate(()=>window.trailReadout());
  const wait=(test,arg)=>page.waitForFunction(test,arg,{timeout:12000});
  const button=id=>page.locator(`#${id}`).click();
  const tap=id=>page.locator(`[data-tile-id="${id}"]`).click();
  const buttonForCard=num=>page.locator(`[data-card="${num}"]`).click();
  const ready=()=>wait(()=>window.trailReadout?.().pairs.length>0);
  const tiles=r=>r.state.board.flatMap(c=>c.tile?[c.tile]:[]);
  const move=async(r,pair=r.state.hint??r.pairs[0],during)=>{
    assert.ok(pair?.length===2);
    await tap(pair[0]);await tap(pair[1]);
    if(during)await during();
    await wait(n=>window.trailReadout().state.moves===n,r.state.moves+1);
  };
  const playTo=async(test,choose)=>{
    for(let i=0;i<100;i++){
      await wait(()=>{const r=window.trailReadout();return r.pairs.length||['won','gift','blocked','bomb','timeout'].includes(r.modal);});
      const r=await read();if(test(r))return r;
      if(r.modal==='gift'){await button('ack-booster');continue;}
      if(r.modal==='blocked'){await button('shuffle-board');continue;}
      if(r.modal)throw Error(`Unexpected ${r.modal} in ${r.state.layout}`);
      await move(r,choose?.(r));
    }
    assert.fail('Move limit reached');
  };
  const reloadWith=async({col,num,progress,collection,wallet,lastCard,clearSteps=[],stay=false})=>{
    await page.evaluate(({key,col,num,progress,collection,wallet,lastCard,clearSteps})=>{
      const save=JSON.parse(localStorage.getItem(key));
      save.data.options.lvl_col=col;save.data.progress[col].current_num=num;
      save.data.progress[col].amount_lvl=num-1;
      Object.assign(save.data.progress,progress);Object.assign(save.data.wallet,wallet);
      if(collection)for (const [i,level] of Object.entries(collection))for(const card of save.data.collection[i]) card.lvl=level;
      if(lastCard)Object.assign(save.data.collection[col][0],{lvl:0,free:1});
      if(clearSteps.length){
        const steps=save.data.progress.tutorial_steps_done;
        const entries=Array.isArray(steps)?steps.map((v,i)=>[String(i+1),v]):Object.entries(steps);
        save.data.progress.tutorial_steps_done=Object.fromEntries(entries.filter(([i,v])=>v!=null&&!clearSteps.includes(Number(i))));
      }
      localStorage.setItem(key,JSON.stringify(save));
    },{key:KEY,col,num,progress,collection,wallet,lastCard,clearSteps});
    await page.reload();await page.locator('#region-'+col).waitFor();
    if(!stay){await button('region-'+col);await button('start-level');await ready();}
  };
  await page.locator('#start-level').waitFor();
  await frame('entry','新档：教学开始提示');assert.equal((await read()).modal,'start');
  const releasedAt=(await read()).time;
  await button('start-level');await frame('entry','点击后过渡到真实棋盘');
  await ready();assert.equal((await read()).state.layout,'00_01_01');
  await frame('tutorialLayout','00_01_01：原始棋盘和18张牌');assert.equal(tiles(await read()).length,18);
  await wait(()=>window.trailReadout().motion.lesson===1);
  let r=await read();assert.equal(r.motion.examples,1);assert.ok(r.time-releasedAt>=.48,`Hint shown too early: ${r.time-releasedAt}`);
  const [a,b]=r.state.hint;assert.equal(r.state.target,a);
  await frame('hand','第一目标；白手点击');await tap(a);assert.equal((await read()).state.target,b);
  await frame('hand','选中第一枚；白手切到第二枚');
  await button('pause-button');assert.equal((await read()).state.target,undefined);await frame('hand','暂停，白手隐藏');
  await button('resume-level');assert.equal((await read()).state.target,b);
  await tap(a);assert.equal((await read()).state.target,a);await frame('hand','取消选择后，白手回到第一枚');
  await frame('examples','一段直线');
  for(const n of [1,2,3]){
    await wait(i=>window.trailReadout().motion.lesson===i,n);
    if(n!==1){await frame('examples',`${n} 段刚出现`);await page.waitForTimeout(740);await frame('examples',`${n} 段闪亮`);}
    r=await read();assert.equal(r.motion.examples,n);assert.equal(r.motion.hintEmitters,4);
    await move(r,r.state.hint,n===1?()=>frame('match','真实配对，连接线和牌高亮'):undefined);
    if(n===1){assert.equal(tiles(await read()).length,16);await frame('tutorialLayout','提交第一次配对，余16张');await frame('match','消除提交后的棋盘');}
  }
  let third=await read();assert.equal(third.motion.lessonDone,true);assert.equal(third.state.target,undefined);
  assert.equal(third.motion.examples,0);await frame('examples','第三对完成，教学卡片全部移除');
  await frame('hintEdge','教学结束：旧目标亮边撤销');
  await wait(()=>window.trailReadout().motion.hintEmitters===4);
  r=await read();assert.ok(r.time-third.time>=4&&r.time-third.time<5.5);assert.equal(r.state.target,undefined);
  await frame('hintEdge','约五秒空闲恢复四束提示，白手不再出现');
  await playTo(r=>r.modal==='won');await frame('tutorialDone','教学结算，尚未领取');
  await button('claim-level');assert.equal((await read()).profile.tutorial,true);await frame('tutorialDone','保存教学完成后进入地图');
  await button('settings-button');await frame('settings','设置打开');
  const sound=(await read()).profile.options.is_sound;await button('is_sound');assert.equal((await read()).profile.options.is_sound,!sound);
  await frame('settings','开关状态更新');await button('is_sound');await button('close-modal');
  await frame('settings','关闭设置');
  await reloadWith({col:2,num:17,collection:{1:1},wallet:{gems:150,rockets:15},stay:true});
  await button('region-2');
  await wait(()=>window.trailReadout().modal==='start'&&window.trailReadout().motion.fuses?.length===0);
  await frame('bomb','第 17 关开始窗遮住棋盘，未发射引线粒子');
  await button('start-level');await ready();
  assert.equal((await read()).state.layout,'02_17_01');
  await frame('round','真实第17关第一盘');
  // Clear the shortest-fuse pair first; a real rocket is available if a bomb is frozen/inaccessible.
  for(let n=0;n<56&&(await read()).state.layout==='02_17_01';n++){
    await wait(()=>{const r=window.trailReadout();return r.pairs.length||['blocked','gift','bomb'].includes(r.modal);});
    r=await read();if(r.state.layout!=='02_17_01')break;
    if(r.modal==='gift'){await button('ack-booster');continue;}
    if(r.modal==='blocked'){await button('shuffle-board');continue;}
    assert.notEqual(r.modal,'bomb','Must clear the original first board');
    const fuse=new Map(tiles(r).filter(t=>t.bomb!=null).map(t=>[t.id,t.bomb]));
    const urgency=pair=>Math.min(...pair.map(id=>fuse.get(id)??999));
    const route=r.pairs.sort((a,b)=>urgency(a)-urgency(b))[0];
    if(Math.min(...fuse.values())<=2&&urgency(route)>1&&r.profile.wallet.rockets){await button('rocket-button');continue;}
    await move(r,route);
  }
  await ready();r=await read();assert.equal(r.state.layout,'02_17_02');
  await frame('round','第一盘结束后自动接续第二盘，未领取关卡奖励');
  const bombs=r=>tiles(r).filter(t=>t.bomb!=null);
  const fuseIds=r=>r.motion.fuses.map(Number).sort((a,b)=>a-b);
  const allFuses=r=>assert.deepEqual(fuseIds(r),bombs(r).map(t=>t.id).sort((a,b)=>a-b));
  assert.deepEqual([...new Set(bombs(r).map(t=>t.bomb))].sort(),[2,4,6]);
  const fuseTile=bombs(r).find(t=>t.bomb===2).id;
  const fusePixels=id=>page.evaluate(id=>{
    const target=document.querySelector(`[data-tile-id="${id}"]`);
    const c=document.getElementById('board');
    const x=c.width*parseFloat(target.style.left)/100,y=c.height*parseFloat(target.style.top)/100;
    const data=c.getContext('2d').getImageData(x+22,y-15,32,34).data;
    return data.reduce((hash,n)=>Math.imul(hash^n,16777619),2166136261);
  },id);
  allFuses(r);
  const still=r,pixels=await fusePixels(fuseTile);
  await frame('bomb','02_17_02：初始 02/04/06，存活炸弹引线循环相位 A');
  await wait(t=>window.trailReadout().time>t+.75,still.time);
  r=await read();allFuses(r);assert.equal(r.state.moves,still.state.moves);
  assert.notEqual(await fusePixels(fuseTile),pixels,'Fuse-area Canvas pixels must change after the first cycle and all initial births expire');
  await frame('bomb','超过首批粒子寿命，计数不变，引线循环相位 B');
  const safePairs=r=>r.pairs.filter(p=>p.every(id=>!r.state.bombs.includes(id)));
  const first=safePairs(r).find(a=>safePairs(r).some(b=>b.every(id=>!a.includes(id))));
  assert.ok(first,'The second board needs two disjoint non-bomb connections');
  await move(r,first);await ready();r=await read();assert.ok(bombs(r).some(t=>t.bomb===1));allFuses(r);
  await frame('bomb','一次成功连接后，最短计数 01，引线仍在发射');
  const second=safePairs(r)[0];assert.ok(second,'A second non-bomb connection is still playable');
  await move(r,second);
  await wait(()=>{const r=window.trailReadout();return r.motion.bombAnimating&&r.motion.blasts===1;});
  r=await read();assert.equal(r.state.status,'bomb');assert.equal(r.modal,null);
  assert.ok(!fuseIds(r).includes(r.state.bombs[0])&&fuseIds(r).includes(r.state.bombs[1]),'Only the fired bomb should stop emitting');
  await frame('bomb','首枚爆炸并停止引线，未起爆牌继续发射，未弹失败窗');
  await wait(()=>{const r=window.trailReadout();return r.motion.bombAnimating&&r.motion.blasts>=2;});
  r=await read();assert.ok(r.state.bombs.slice(0,r.motion.blasts).every(id=>!fuseIds(r).includes(id)));
  await frame('bomb','随后爆炸，已爆牌无引线且输入仍锁定');
  await page.locator('#restart-level').waitFor();r=await read();assert.equal(r.modal,'bomb');assert.deepEqual(fuseIds(r),[]);
  await frame('bomb','最后爆点后约一秒出现失败窗，无引线残留');
  await button('restart-level');await button('start-level');await ready();
  r=await read();assert.equal(r.state.layout,'02_17_01');assert.equal(r.state.moves,0);assert.equal(r.modal,null);allFuses(r);
  await frame('bomb','重开回真实第一盘，新棋盘存活炸弹重新发射');

  const hasCue=id=>page.waitForFunction(id=>window.trailReadout().motion.uiCue===id,id,{timeout:22000});
  const chestKind=kind=>wait(kind=>window.trailReadout().motion.chest===kind,kind);
  const step=(r,i)=>!!r.profile.tutorialSteps?.[Array.isArray(r.profile.tutorialSteps)?i-1:i];
  await reloadWith({col:1,num:1,collection:{1:0},wallet:{hints:0},stay:true});
  assert.equal(await page.locator('#region-1').isEnabled(),true);await frame('map','第一树可进入，下一树未达标');
  await hasCue('region-1');await frame('mapTutor','首次地图亮起前往第一树的手指');
  await button('region-1');assert.equal((await read()).modal,'start');await frame('map','按树打开对应关卡');
  await frame('mapTutor','进关后旧地图手指撤销');assert.notEqual((await read()).motion.uiCue,'region-1');
  await frame('start','正式关开始窗口挡住格子交互');assert.deepEqual((await read()).pairs,[]);
  await button('start-level');await wait(()=>window.trailReadout().motion.field==='enter');
  await frame('start','Play 后牌阵散入');await frame('field','牌阵入场时刻');await ready();
  assert.equal((await read()).motion.field,null);await frame('field','完整牌阵与可选格子');
  r=await read();const gems=r.profile.wallet.gems;
  await button('hint-button');assert.equal((await read()).modal,'buy-hints');await frame('hintPurchase','库存为零，打开本地提示购买');
  await button('close-modal');assert.equal((await read()).profile.wallet.gems,gems);await frame('hintPurchase','取消不消费');
  await button('hint-button');await button('buy-booster');r=await read();assert.ok(r.profile.wallet.hints>0);
  await frame('boosters','购买后提示按钮显示新库存');await hasCue('hint-button');await frame('hintTutor','正式关空闲，提示道具白手出现');
  const hints=r.profile.wallet.hints;await button('hint-button');r=await read();assert.equal(r.profile.wallet.hints,hints-1);
  await frame('boosters','实际使用后库存只减一');await frame('hintTutor','使用后白手退出、合法连接目标亮起');
  await move(r,r.pairs[0],async()=>{await wait(()=>window.trailReadout().motion.points);await frame('points','成功连线已在准备飞分');});
  await wait(()=>window.trailReadout().modal==='gift');r=await read();assert.equal(step(r,7),false);
  await frame('points','分数完成同步并进入道具教学结算');await frame('reward','提示赠礼说明，未完成步骤');
  await button('ack-booster');assert.equal(step(await read(),7),true);assert.equal((await read()).profile.wallet.hints,hints-1);
  await frame('reward','确认只写教学步骤，不再发库存');
  await playTo(r=>r.modal==='won');r=await read();assert.equal(r.state.moves,20);assert.ok(r.state.win.chest);
  await frame('scoreResult','真实 01_01_01 清盘结算');await frame('chestWinTutor','首关结果提示获得箱和三星减锁');
  await button('claim-level');await hasCue('chest-button');r=await read();assert.equal(r.profile.progress[1].current_num,2);
  await frame('scoreResult','原交易推进关卡，结算窗关闭');await frame('chestWinTutor','回地图指向宝箱入口');
  const slot=r.profile.wallet.chest_slots[0];assert.equal(slot.type,3);assert.ok(slot.locks>0);
  await reloadWith({col:1,num:2,wallet:{keys:0,last_key_use_time:Math.floor(Date.now()/1000)},stay:true});await button('chest-button');
  await chestKind(`idle_chest_${slot.locks}`);await frame('chestLanding','原 3 号箱入场');
  await frame('spinePlayer','进入宝箱后的原 Spine 附件');
  await hasCue('chest-action');await frame('chestLanding','落定后在真实锁数循环待机');
  await frame('chestTutorial','延迟后手指指向首箱按钮');
  await button('chest-action');assert.equal((await read()).modal,'keys');await hasCue('get-keys-2');await frame('keysTutor','无钥匙时，免费钥匙选项有手指');
  await button('get-keys-2');r=await read();assert.equal(step(r,6),true);assert.ok(r.profile.wallet.keys>=slot.locks);await frame('keysTutor','原交易发钥匙并回箱界面');
  await frame('wallet','免费钥匙收入后的钱包反馈');
  await button('chest-action');await chestKind(`lock_open_${slot.locks}`);await frame('chestUnlock','实际扣一把钥匙，播放对应破锁动画');
  await chestKind(`idle_chest_${slot.locks-1}`);assert.equal((await read()).profile.wallet.keys,r.profile.wallet.keys-1);
  await frame('chestUnlock','换到少一把锁的待机循环');await frame('wallet','消耗后的计数同步');
  for(let i=slot.locks-1;i>0;i--){await button('chest-action');await chestKind(`idle_chest_${i-1}`);}
  await frame('chestOpen','最后一锁去掉后可打开');await button('chest-action');await chestKind('chest_open');
  await frame('chestOpen','使用原 3 号箱开盖动作');await frame('spinePlayer','Spine 开盖与原附件切换');
  await chestKind('chest_opened');await frame('chestOpen','已打开待机');await frame('chestPrizes','已到账的奖励逐个显示');
  assert.equal(step(await read(),4),true);await button('close-chest');await frame('chestPrizes','回地图后奖励卡片撤销');
  await frame('chestTutorial','打开确认后保存步骤、取消手指');
  await hasCue('chest-button');await button('chest-button');await hasCue('purchase-chest');await frame('chestBuy','金币购箱指引');
  r=await read();await button('purchase-chest');await chestKind('chest_open');await chestKind('chest_opened');
  assert.equal((await read()).profile.wallet.coins,r.profile.wallet.coins-r.profile.chestPrice);assert.equal(step(await read(),5),true);
  await frame('chestBuy','真实金币交易打开 6 号箱，没有现金服务');await button('close-chest');
  await button('collection-button');r=await read();const free=r.profile.cards.find(c=>c.col===1&&c.free>0);assert.ok(free);
  await hasCue('card-'+free.num);await frame('journalTutor','手指指向第一张可领卡片');await frame('cardsTutor','升级前免费牌与原步骤');
  await frame('journal','初始图鉴');await frame('monsterBack','实际图鉴卡背 blur 循环（不声称空原件可播放）');
  await buttonForCard(free.num);await wait(()=>window.trailReadout().modal==='tips');
  assert.equal(step(await read(),2),true);assert.equal(await page.locator('#ack-tips').isEnabled(),false);await frame('tips','首次获得新卡进入原提示窗');
  await page.locator('#ack-tips:enabled').waitFor();await frame('tips','等待后确认按钮放行');await button('ack-tips');
  r=await read();assert.equal(r.profile.cards.find(c=>c.col===1&&c.num===free.num).lvl,1);
  await frame('journal','返回已升级图鉴');await frame('cardsTutor','新卡保存且不会重复新手步骤');
  await button('close-modal');await frame('journalTutor','关闭图鉴，手指销毁');await frame('monsterBack','离开后卡背不可见');

  await reloadWith({col:1,num:9,wallet:{rockets:2},clearSteps:[8]});
  await hasCue('rocket-button');await frame('rocketTutor','第一收藏第九关指向原火箭');
  r=await read();await frame('rocket','点击前的实际局面');await button('rocket-button');
  await wait(()=>window.trailReadout().motion.rocket==='flying');await page.waitForTimeout(550);await frame('rocket','真实火箭暗场、飞行和尾迹');
  await wait(()=>window.trailReadout().modal==='gift');assert.equal((await read()).state.moves,1);await frame('rocket','落点消除后进入说明');
  await button('ack-booster');assert.equal(step(await read(),8),true);assert.equal((await read()).profile.wallet.rockets,r.profile.wallet.rockets-1);
  await frame('rocketTutor','按规则完成一次并持久化');

  await reloadWith({col:2,num:3,collection:{1:1}});r=await read();assert.equal(r.state.mode,2);assert.equal(Boolean(r.state.started),false);
  await frame('clock','限时尚未在倒数');const pair=r.pairs[0];await tap(pair[0]);await wait(t=>window.trailReadout().state.time<t,r.state.time-.25);
  await button('pause-button');const stopped=(await read()).state.time;await page.waitForTimeout(220);assert.equal((await read()).state.time,stopped);
  await frame('clock','暂停时计时不走');await button('resume-level');await tap(pair[1]);
  await wait(()=>window.trailReadout().motion.points);await page.waitForTimeout(230);await frame('clock','恢复后连接并飞出加时');

  await reloadWith({col:3,num:5,collection:{1:1,2:1},progress:{shuffles:0},clearSteps:[9],wallet:{gems:950}});
  let ice=false,cover=false,shuffle=false;
  const pool=r=>[tiles(r).map(t=>`${t.col}:${t.num}:${t.lvl}`).sort(),tiles(r).map(t=>t.effect).sort()];
  for(let n=0;n<100&&!(ice&&cover&&shuffle);n++){
    await wait(()=>{const r=window.trailReadout();return r.pairs.length||['blocked','gift','won'].includes(r.modal);});r=await read();
    if(r.modal==='won')break;
    if(r.modal==='gift'){await button('ack-booster');continue;}
    if(r.modal==='blocked'){
      if(!shuffle)await frame('shuffle','原路径检测判定无路，显示洗牌按钮');
      const before=pool(r);await button('shuffle-board');
      assert.equal((await read()).motion.shuffled,(r.motion.shuffled??0)+1);
      if(!shuffle)await frame('shuffle','点击提交重排后的离场与散入时段');
      await wait(()=>{const r=window.trailReadout();return r.pairs.length||['gift','blocked'].includes(r.modal);});
      assert.deepEqual(pool(await read()),before);
      if(!shuffle)await frame('shuffle','重排后牌池未变且可继续游戏');shuffle=true;continue;
    }
    const byId=new Map(tiles(r).map(t=>[t.id,t]));
    const options=r.pairs.map(p=>p.map(id=>byId.get(id)));
    const adjacent=(a,b)=>Math.abs(a.x-b.x)+Math.abs(a.y-b.y)===1;
    const chosen=(!cover&&options.find(p=>p.every(t=>t.effect===43)))||(!ice&&options.find(p=>p.some(t=>tiles(r).some(k=>k.effect===42&&adjacent(k,t)))))||options[0];
    await move(r,chosen.map(k=>k.id),async()=>{
      const current=await read();
      if(current.motion.move==='reveal'&&!cover){await frame('coverIce','点击问号有效配对并开始揭盖');cover=true;}
      if(current.motion.ice&&!ice){await frame('coverIce','相邻消除触发冰裂');ice=true;}
    });
  }
  assert.ok(ice&&cover,'Real 03_05 layout must exercise both covers and ice');

  // 冰块测试会将第二组卡片全部升过级。这里重置该组，单独检查第一棵树解锁第二棵的条件。
  await reloadWith({col:1,num:2,collection:{1:1,2:0},lastCard:true,stay:true});
  assert.equal(await page.locator('#region-2').isEnabled(),false);
  await frame('treeUnlock','倒数一张牌未取得，第二树仍上锁');
  await button('collection-button');await buttonForCard(1);assert.equal((await read()).profile.last,2);
  await button('close-modal');await button('map-button');await hasCue('region-2');
  assert.equal(await page.locator('#region-2').isEnabled(),true);await frame('treeUnlock','真实卡牌升级解锁第二树并出现滑动指引');
  await button('region-2');assert.equal((await read()).state.col,2);await frame('treeUnlock','第二树可以真实进关');

  await reloadWith({col:2,num:3,wallet:{chest_slots:{0:{type:4,locks:4,col:2,amount:3}},keys:3},stay:true});
  await button('chest-button');await chestKind('idle_chest_4');await frame('chestExtraIdle','受控存档：真实 4 号箱四锁待机');
  await button('chest-action');await chestKind('idle_chest_3');await frame('chestExtraIdle','实际使用钥匙后切三锁待机');
};
