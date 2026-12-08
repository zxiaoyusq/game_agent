const {chromium}=require('C:/Users/nenghong.zhao/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const test=require('node:test'), assert=require('node:assert/strict'), path=require('node:path');
const root=path.resolve(__dirname,'../analysis/v232_online_candidate/game');
test('playtime UI uses native Play anchor and recovers pending and failed-ad claims',async()=>{
 const browser=await chromium.launch({headless:true,channel:'chrome'});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844}});
  await page.route('http://fixture.local/images/**',route=>route.fulfill({path:path.join(root,'images',path.basename(new URL(route.request().url()).pathname))}));
  await page.setContent('<base href="http://fixture.local/"><canvas id="c2canvas" width="390" height="794" style="position:fixed;inset:0 auto auto 0"></canvas>');
  await page.evaluate(()=>{
   window.nativePlay={uid:23,visible:true,x:640,y:560,width:300,height:300,layer:{layerToCanvas:(x,y,axis)=>axis?195+(x-640)*390/720:505+(y-560)*390/720}};
   window.cr_getC2Runtime=()=>({running_layout:{name:'menu'},canvas:document.querySelector('canvas'),types:{t18:{instances:[window.nativePlay]}}});
   window.oneConnectI18n={current:()=>window.locale||'en',direction:()=>window.locale==='ar'?'rtl':'ltr'};
   window.oneConnectCombiSdkAdapter={rewardAvailable:()=>true};
   window.fixture={available:true,unlocked:false,day:1,activeSeconds:120,tiers:[3,5,10].map((tier,i)=>({tier,seconds:tier*60,kind:['hint','hammer','shuffle'][i],count:i+1,grantId:'g'+tier,eligible:false,claimed:false,multiplier:null,pending:false}))};
   window.oneConnectCommercialRewards={playtime:{state:()=>window.fixture},claim:(type,tier,mult,cb)=>{window.lastClaim=[type,tier,mult];if(mult===2&&!window.fixture.tiers[0].pending){cb(false);return true;}const t=window.fixture.tiers.find(t=>t.tier===tier);t.claimed=true;t.eligible=false;cb(true);return true;}};
  });
  await page.addScriptTag({path:path.join(root,'playtime-reward-ui.js')});
  await page.evaluate(()=>window.oneConnectPlaytimeRewardUI.install());
  const entry=page.locator('#oc-playtime-entry'), panel=page.locator('#oc-playtime-panel');
  assert(await entry.isHidden());
  await page.evaluate(()=>{window.fixture.unlocked=true;window.dispatchEvent(new Event('resize'));});
  await entry.waitFor();
  const rect=await entry.boundingBox();assert(Math.abs(rect.x+rect.width/2-195)<2);assert(rect.y>=584);assert(rect.y+rect.height<=794);
  for(const height of [278,322,300]){await page.evaluate(h=>{window.nativePlay.height=h;window.dispatchEvent(new Event('resize'));},height);const next=await entry.boundingBox();assert(Math.abs(next.y-rect.y)<.1,'chest must not follow the live Play sprite breathing height');assert(Math.abs(next.width-rect.width)<.1);}
  assert.equal(await entry.locator('img').evaluate(e=>getComputedStyle(e).animationName),'none','countdown chest remains still');
  assert((await entry.innerText()).includes('01:00'));
  await entry.click();await panel.waitFor();assert.equal(await panel.locator('[data-tier]').count(),3);
  await page.waitForFunction(()=>[...document.querySelectorAll('#oc-playtime-entry img,#oc-playtime-panel img')].every(i=>i.complete&&i.naturalWidth>0));
  const free=panel.locator('[data-action=claim-free]'),double=panel.locator('[data-action=claim-double]');
  assert(await free.isDisabled());assert(await double.isDisabled());
  await page.evaluate(()=>{window.fixture.activeSeconds=180;window.fixture.tiers[0].eligible=true;});
  await free.waitFor();await page.waitForFunction(()=>!document.querySelector('[data-action=claim-free]').disabled);
  assert.match(await entry.locator('img').evaluate(e=>getComputedStyle(e).animationName),/breathe/,'claimable chest uses centered scale breathing');
  assert(await double.isEnabled());await double.click();assert(await free.isEnabled());
  await page.evaluate(()=>{window.fixture.tiers[0].pending=true;window.fixture.tiers[0].multiplier=2;});
  await page.waitForFunction(()=>document.querySelector('[data-action=claim-free]').disabled);assert(await double.isEnabled());
  await double.click();assert.deepEqual(await page.evaluate(()=>window.lastClaim),['playtime',3,2]);
  await page.evaluate(()=>{window.locale='ar';window.dispatchEvent(new Event('oneconnect:language'));});
  assert.equal(await panel.getAttribute('dir'),'rtl');const x=await free.boundingBox(),y=await double.boundingBox();assert(x.x<y.x);
  for(const locale of ['en','zh','es','pt','fr','ur','hi','ru','ar','id','th','tr','bn']){
   await page.evaluate(code=>{window.locale=code;window.dispatchEvent(new Event('oneconnect:language'));},locale);
   assert(await panel.locator('h2').innerText());
   const boxes=await panel.locator('.oc-play-actions').evaluate(e=>[...e.querySelectorAll('button')].map(b=>{const t=b.querySelector('span');return t.scrollWidth<=t.clientWidth+1&&t.scrollHeight<=b.clientHeight;}));assert(boxes.every(Boolean),locale);
  }
  await page.locator('[data-action=close]').click();await panel.waitFor({state:'hidden'});
  await page.evaluate(()=>{window.fixture.tiers.forEach(t=>t.claimed=true);window.dispatchEvent(new Event('resize'));});
  await entry.waitFor({state:'hidden'});
 }finally{await browser.close();}
});
