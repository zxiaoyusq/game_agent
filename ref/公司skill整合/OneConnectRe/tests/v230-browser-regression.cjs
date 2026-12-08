'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('C:/Users/nenghong.zhao/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const root=path.resolve(__dirname,'..'),out=path.join(root,'analysis/v230_optimization_20261110');
const target=process.argv[2]||'analysis/v230_optimization_20261110/release-candidate/';
const label=process.argv[3]||'regression';
function snapshot(){
 const r=cr_getC2Runtime(),v=Object.fromEntries(r.all_global_vars.map(x=>[x.name,x.data])),rect=r.canvas.getBoundingClientRect(),scale=(r.isRetina?r.devicePixelRatio:1);
 return {layout:r.running_layout.name,v,guide:window.oneConnectTutorial.state(),second:window.oneConnectSecondGuide.state(),
  tiles:r.types.t5.instances.map(t=>({uid:t.uid,kind:t.instance_vars[0],row:t.instance_vars[1],col:t.instance_vars[2],frame:t.cur_frame,
   x:rect.left+t.layer.layerToCanvas(t.x,t.y,true)*scale*rect.width/r.canvas.width,
   y:rect.top+t.layer.layerToCanvas(t.x,t.y,false)*scale*rect.height/r.canvas.height}))};
}
function pairFor(state){
 const rows=state.v.ROWS_COUNT,cols=state.v.COLUMNS_COUNT;
 const grid=Array.from({length:rows+2},()=>Array(cols+2).fill(null));
 for(const t of state.tiles)if(t.row>0&&t.col>0&&t.row<=rows&&t.col<=cols)grid[t.row][t.col]=t;
 function connects(a,b){
  const q=[[a.col,a.row,-1,0]],seen=new Set();
  for(let i=0;i<q.length;i++){
   const [x,y,dir,n]=q[i];
   for(let d=0;d<4;d++){
    const turns=n+(dir!==-1&&d!==dir?1:0);if(turns>2)continue;
    const nx=x+[1,-1,0,0][d],ny=y+[0,0,1,-1][d];
    if(nx<0||ny<0||nx>=cols+2||ny>=rows+2)continue;
    if(nx===b.col&&ny===b.row)return true;
    if(grid[ny][nx])continue;
    const key=[nx,ny,d,turns].join();if(!seen.has(key)){seen.add(key);q.push([nx,ny,d,turns]);}
   }
  }
  return false;
 }
 for(let i=0;i<state.tiles.length;i++)for(let j=i+1;j<state.tiles.length;j++){
  const a=state.tiles[i],b=state.tiles[j];if(a.kind===b.kind&&connects(a,b))return [a,b];
 }
 return null;
}
async function main(){
 const b=await chromium.launch({headless:true,channel:'chrome'}),results={target,steps:[],errors:[],failedRequests:[]};
 let currentPage;
 try{
  const c=await b.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:1,serviceWorkers:'block'}),p=await c.newPage();
  currentPage=p;
  p.on('pageerror',e=>results.errors.push(e.message));
  p.on('response',r=>{if(r.status()>=400)results.failedRequests.push({url:r.url(),status:r.status()});});
  await p.goto('http://127.0.0.1:18753/'+target+'index.html');
  await p.waitForFunction(()=>window.cr_getC2Runtime?.()?.running_layout?.name==='menu');
  await p.waitForTimeout(800);
  await p.getByRole('button',{name:'Settings',exact:true}).click();
  await p.waitForTimeout(300);
  await p.getByRole('dialog',{name:'Settings',exact:true}).waitFor({state:'visible'});
  await p.getByText('HOW TO PLAY',{exact:true}).click();
  await p.getByRole('dialog',{name:'How to play',exact:true}).waitFor({state:'visible'});
  await p.screenshot({path:path.join(out,label+'-how-to-play.png')});
  await p.getByRole('button',{name:'Close how to play'}).click();await p.waitForTimeout(300);
  await p.locator('#oc-home-settings .close').click();await p.waitForTimeout(300);
  results.steps.push('home settings and How to play open/close');
  await p.mouse.click(195,530);
  await p.waitForFunction(()=>window.oneConnectTutorial?.state().active);
  let initial=await p.evaluate(snapshot);
  results.initial=initial;
  await p.waitForTimeout(6400);
  let idle1=await p.evaluate(snapshot);
  assert.equal(idle1.v.tip,initial.v.tip);assert.equal(idle1.v.timer,initial.v.timer);
  results.steps.push('level 1 idle guide leaves hint stock and first-touch timer unchanged');
  await p.mouse.click(15,650);await p.waitForTimeout(100);await p.mouse.click(15,650);
  await p.waitForFunction(()=>!window.oneConnectTutorial.state().active);
  results.steps.push('two clicks outside skip today\'s first tutorial');
  await p.screenshot({path:path.join(out,label+'-outside-skip.png')});
  async function clearLevel(level){
   for(let n=0;n<90;n++){
    let s=await p.evaluate(snapshot);
    if(s.layout!=='game'||s.v.level!==level||s.tiles.length===0)return;
    const guided=s.second?.active&&s.second.tiles?.map(uid=>s.tiles.find(t=>t.uid===uid));
    const pair=guided&&guided.length===2&&guided.every(Boolean)?guided:pairFor(s);
    if(!pair)throw Error('no connectable pair at level '+level+' count '+s.tiles.length);
    const before=s.tiles.length;
    for(const t of pair){await p.mouse.click(t.x,t.y);await p.waitForTimeout(100);}
    await p.waitForFunction(before=>cr_getC2Runtime().types.t5.instances.length<before,before,{timeout:5000});
    await p.waitForTimeout(400);
   }
   throw Error('pair loop limit');
  }
  await clearLevel(1);
  results.afterClear=await p.evaluate(snapshot);
  await p.screenshot({path:path.join(out,label+'-after-clear.png')});
  // Level one intentionally advances automatically, without a result panel.
  await p.waitForFunction(()=>{const r=cr_getC2Runtime();return r.running_layout.name==='game'&&r.all_global_vars.find(x=>x.name==='level').data===2&&r.types.t5.instances.length>0},{},{timeout:12000});
  let level2=await p.evaluate(snapshot);results.level2=level2;
  await p.waitForTimeout(6600);
  const idle2=await p.evaluate(snapshot);assert.equal(idle2.v.tip,level2.v.tip);
  results.steps.push('natural level 1 clearance/automatic transition to level 2; idle hint does not consume stock');
  // Complete the short level-2 guide through its currently displayed targets.
  for(let i=0;i<3;i++){
   let s=await p.evaluate(snapshot);
   if(!s.second?.active)break;
   const pair=await p.evaluate(()=>{
    const r=cr_getC2Runtime(),rect=r.canvas.getBoundingClientRect(),ratio=r.isRetina?r.devicePixelRatio:1;
    const refs=[...document.querySelectorAll('#oc-second-guide image')].map(e=>e.getBoundingClientRect());
    return refs.filter(x=>x.width>0).map(x=>({x:x.x+x.width/2,y:x.y+x.height/2}));
   });
   if(pair.length!==2)break;
   for(const t of pair){await p.mouse.click(t.x,t.y);await p.waitForTimeout(100)}await p.waitForTimeout(500);
  }
  const beforeHint=await p.evaluate(snapshot);
  const hint=await p.locator('[data-tool-id="hint"]').boundingBox();
  assert(hint,'hint HUD slot present');
  await p.mouse.click(hint.x+hint.width/2,hint.y+hint.height/2);
  await p.waitForFunction(()=>oneConnectToolLockDialog.isOpen());
  assert.equal((await p.evaluate(snapshot)).v.tip,beforeHint.v.tip);
  await p.getByRole('button',{name:'OK',exact:true}).last().click();
  await p.waitForFunction(()=>!oneConnectToolLockDialog.isOpen());
  results.steps.push('level 2 hint remains locked; clicking does not consume stock');
  const hammer=await p.locator('[data-tool-id="hammer"]').boundingBox();
  await p.mouse.click(hammer.x+hammer.width/2,hammer.y+hammer.height/2);
  await p.waitForFunction(()=>oneConnectToolLockDialog.isOpen());
  await p.screenshot({path:path.join(out,label+'-locked-tool.png')});
  // Closing the visible dialog uses its actual button.
  const close=p.getByRole('button',{name:'OK',exact:true});
  await close.last().click();
  await p.waitForFunction(()=>!oneConnectToolLockDialog.isOpen());
  results.steps.push('locked hammer dialog opens and closes');
  await p.screenshot({path:path.join(out,label+'-level2.png')});
  await clearLevel(2);
  await p.waitForFunction(()=>window.oneConnectHost.events().some(e=>e.type==='screen.SCREEN_BONUS'&&e.id>50),{},{timeout:10000});
  await p.waitForTimeout(700);
  await p.screenshot({path:path.join(out,label+'-bonus-chest.png')});
  await p.mouse.click(195,422);
  await p.waitForFunction(()=>!document.querySelector('.oc-result-candidate').hidden,{},{timeout:12000});
  await p.waitForTimeout(2600);
  await p.screenshot({path:path.join(out,label+'-victory.png')});
  results.steps.push('natural level 2 clearance and victory/particle animation');
  await p.locator('.oc-result-candidate .next').click();
  await p.waitForFunction(()=>{const r=cr_getC2Runtime();return r.all_global_vars.find(x=>x.name==='level').data===3&&r.types.t5.instances.length>0},{},{timeout:12000});
  results.steps.push('victory Next enters level 3');
  results.final=await p.evaluate(snapshot);
  assert.equal(results.errors.length,0,JSON.stringify(results.errors));
  assert.equal(results.failedRequests.length,0,JSON.stringify(results.failedRequests));
  results.status='PASS';
 }catch(e){results.status='FAIL';results.error=e.stack;if(currentPage){results.failureState=await currentPage.evaluate(snapshot).catch(()=>null);results.events=await currentPage.evaluate(()=>window.oneConnectHost?.events()).catch(()=>null);await currentPage.screenshot({path:path.join(out,label+'-failure.png')}).catch(()=>{});}throw e;}
 finally{fs.writeFileSync(path.join(out,label+'.json'),JSON.stringify(results,null,2));await b.close();console.log(results.status,results.steps,results.error||'');}
}
module.exports={snapshot,pairFor};
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1;});
