'use strict';
(function(){
 const L=window.CWEventLedger, B=window.CWEventBridge;
 if(!L||!B)return;
 const K='ColorWar.LocalActivity.v1';
 const taskRules=[
  {id:'daily-battle',scope:'daily',metric:'matches',target:1,reward:'daily-medal'},
  {id:'active-play',scope:'daily',metric:'active-seconds',target:15,reward:'play-medal'},
  {id:'first-battle',scope:'starter',metric:'matches',target:1,reward:'starter-medal'},
 ];
 const labels={
  'daily-battle':['Daily Challenge','Complete one Team Brawl today.','Daily medal','gold-badge'],
  'active-play':['Play Rewards','Play actively for 15 seconds in completed Team Brawls.','Play medal','silver-badge'],
  'first-battle':['Starter Missions','Complete your first Team Brawl.','Starter medal','bronze-badge'],
 };
 const begin=()=>({led:L.initial(),earned:{}});
 const settings=()=>({offsetMinutes:-new Date().getTimezoneOffset(),tasks:taskRules});
 const get=()=>{
  try{const s=JSON.parse(localStorage.getItem(K)||'null');if(s?.led&&s.earned&&typeof s.earned==='object')return s;}
  catch{} return begin();
 };
 function write(s){localStorage.setItem(K,JSON.stringify(s));}
 function withLock(fn){
  if(navigator.locks?.request)return navigator.locks.request('colorwar-local-activity-v1',fn);
  return Promise.reject(new Error('Local reward storage unavailable'));
 }
 const weakid=()=>Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
 const track=B.tracker(window.crypto?.randomUUID?.()||weakid());
 function node(tag,cn,label){const e=document.createElement(tag);if(cn)e.className=cn;if(label)e.textContent=label;return e;}
 function update(entry){
  if(!entry)return;
  return withLock(()=>{
   const s=get(), v=L.record(s.led,entry,Date.now(),settings());
   if(v.accepted){s.led=v.state;write(s);}
  }).catch(()=>{});
 }
 async function claim(id){
  return withLock(()=>{
   const storage=get(), now=Date.now(), v=L.claim(storage.led,id,now,settings());
   if(!v.accepted)return false;
   storage.led=v.state;storage.earned[v.reward.claimId]=v.reward.id;
   for(const k of Object.keys(storage.earned))if(k.startsWith('daily-')&&!Object.hasOwn(storage.led.claimed,k))delete storage.earned[k];
   // One atomic local write records the claim AND its awarded local collection entry.
   write(storage);
   return true;
  });
 }
 function render(view,assetImg,nav){
  const src=new URL('./ops-art/',window.location.href), groups=[
   ['daily-battle','daily',"Today's Challenge",'Play a Team Brawl'],
   ['active-play','active','Active-Play Milestone','15 seconds of active play'],
   ['first-battle','starter','Starter Mission','Finish your first Team Brawl'],
  ];
  let screen='hub',message='',busy=false;
  const back=()=>{if(screen==='hub')return false;screen='hub';message='';draw();return true;};
  nav.setBack(back);
  function pic(file,cl){const v=node('img',cl);v.src=new URL(file+'.webp',src);v.alt='';v.decoding='async';return v;}
  function open(name){screen=name;message='';draw();}
  const taskName=t=>t?.state==='claimed'?'Collected':t?.state==='claimable'?'Ready to collect':'In progress';
  const stateArt=t=>t?.state==='claimed'?'state-done':t?.state==='claimable'?'state-ready':'state-open';
  function headArt(k){
   const pane=node('div','cwe-hero cwe-hero--'+k);pane.append(pic(k+'-hero',''));
   return pane;
  }
  const homeSrc=new URL('./ops-home-r2/',window.location.href);
  function homePic(name,cn){
   const im=node('img',cn);im.src=new URL(name+'.webp',homeSrc);
   im.alt='';im.decoding='async';im.draggable=false;return im;
  }
  function hub(state){
   const whole=node('div','cwe-r2-shell'),daily=state.get('daily-battle'),play=state.get('active-play');
   const feature=node('section','cwe-r2-feature');
   feature.setAttribute('aria-labelledby','cwe-r2-daily-label');
   const art=homePic('harbor','cwe-r2-art');
   const info=node('div','cwe-r2-feature-copy'),desc=node('div','cwe-r2-label');
   const title=node('strong',null,'Daily Challenge');title.id='cwe-r2-daily-label';
   const label=taskName(daily);
   desc.append(title,node('small',null,label));
   const com=node('button','cwe-r2-view','View');com.type='button';com.dataset.activity='daily-battle';
   com.setAttribute('aria-label','Daily Challenge');com.onclick=()=>open('daily-battle');
   info.append(desc,com);feature.append(art,info);whole.append(feature);
   const tray=node('div','cwe-r2-tray');
   const row=(id,img,title,description,showsArrow)=>{
    const b=node('button','cwe-r2-row');b.type='button';b.dataset.activity=id;
    b.setAttribute('aria-label',title);b.onclick=()=>open(id);
    const ico=node('span','cwe-r2-badge');ico.append(homePic(img));
    const text=node('span','cwe-r2-label');
    text.append(node('strong',null,title),node('small',null,description));
    b.append(ico,text);if(showsArrow)b.append(homePic('next','cwe-r2-next'));
    return b;
   };
   const playProgress=play?.state==='in-progress'?play.progress+' / '+play.target+' sec':null;
   const playLabel=(play?.state==='claimed'||play?.state==='claimable')?taskName(play):(playProgress??((play?.progress??0)+' / '+(play?.target??15)+' sec'));
   tray.append(row('active-play','play','Play Rewards',playLabel,true),row('first-battle','starter','Starter Missions',taskName(state.get('first-battle')),true),row('harbor','cup','Harbor Cup','Not scheduled',false));
   whole.append(tray,homePic('ribbon','cwe-r2-ribbon'));
   return whole;
  }
  function progress(t,skin){
   const row=node('div','cwe-step'),writeup=node('div','cwe-tile-copy');
   const g=groups.find(g=>g[0]===t.id);
   const num=t.progress+' / '+t.target+(t.id==='active-play'?' sec':'');
   writeup.append(node('strong',null,g[3]),node('small',null,num));
   row.append(pic(skin+'-step','cwe-step-img'),writeup,pic(stateArt(t),'cwe-tile-state'));
   return row;
  }
  function draw(){
   const ledger=get(),data=L.describe(ledger.led,Date.now(),settings()),byId=new Map(data.tasks.map(t=>[t.id,t]));
   const root=node('div','cwe-page');
   nav.setTitle(screen==='hub'?'Activities':screen==='harbor'?'Harbor Cup':labels[screen][0]);
   const activeSheet=view.closest('.cwe-sheet');
   activeSheet?.classList.toggle('cwe-hub-r2',screen==='hub');
   if(screen==='hub'){
    view.replaceChildren(hub(byId));
    view.scrollTop=0;
    return;
   }else if(screen==='harbor'){
    root.append(headArt('cup'));
    const content=node('div','cwe-content'),surface=node('section','cwe-frame');
    surface.append(node('h3',null,'Not scheduled'),node('p',null,'No active Harbor Cup right now. You can still play Team Brawl.'));
    const b=node('button','cwe-cta','Back to Activities');b.type='button';b.onclick=back;
    content.append(surface,b);root.append(content);
   }else{
    const [id,skin,title]=groups.find(g=>g[0]===screen),t=byId.get(id),label=labels[id];
    root.append(headArt(skin));
    const content=node('div','cwe-content'),surface=node('section','cwe-frame');
    surface.append(node('h3',null,title),progress(t,skin),node('p','cwe-rule',label[1]));
    const collection=node('div','cwe-collection');
    collection.append(assetImg(label[3],'cwe-medal'),node('strong',null,skin==='starter'?'Collection: '+label[2]:label[2]),node('small',null,taskName(t)));
    content.append(surface,collection);
    const display=t.state==='claimed'?'Collected':t.state==='claimable'?'Collect': 'Back to Game';
    const btn=node('button','cwe-cta cwe-reward',display);btn.type='button';btn.disabled=busy||t.state==='claimed';
    btn.dataset.reward=id;
    btn.setAttribute('aria-label',t.state==='claimed'?'Collected '+label[2]:t.state==='claimable'?'Collect '+label[2]:'Back to Game');
    btn.onclick=async()=>{
     if(btn.disabled)return;
     if(t.state!=='claimable'){nav.close();return;}
     busy=true;btn.disabled=true;
     const at=screen;
     try{if(await claim(id))message=label[2]+' saved to your local collection.';}
     catch{message='Not saved. Your medal was not claimed.';}
     finally{busy=false;if(screen===at&&view.isConnected)draw();}
    };
    if(data.clockBehind)message='Device date changed. Return to the current date to continue.';
    const info=node('p','cwe-status',message);info.setAttribute('role','status');
    content.append(btn,info);root.append(content);
   }
   const trim=pic('trim','cwe-trim');
   view.replaceChildren(root,trim);
   view.scrollTop=0;
  }
  draw();
 }

 let tickTimer=0;
 function tick(t){
  const wasm=window.unityInstance?.Module?.asm;
  if(wasm?.cwLocalRun){
   const v=(n)=>wasm[n]?.value??0;
   update(track({
    now:t,visible:document.visibilityState==='visible',run:v('cwLocalRun')>>>0,
    mode:v('cwLocalCurrentMode'),done:v('cwLocalCompleted')>>>0,frame:v('cwCameraFrames'),
    move:v('cwMoveInput'),result:v('cwLocalResultVisible'),resultMode:v('cwLocalResultMode'),win:v('cwLocalVictory')
   }));
  }

 }
 const start=()=>{if(!tickTimer)tickTimer=setInterval(()=>tick(performance.now()),125);}; start();
 window.addEventListener('pagehide',()=>{clearInterval(tickTimer);tickTimer=0;});window.addEventListener('pageshow',start);
 window.CWLocalEventsUI=Object.freeze({render});
})();
