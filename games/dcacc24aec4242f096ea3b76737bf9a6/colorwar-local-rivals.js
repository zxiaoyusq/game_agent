'use strict';
(function(){
 const key='ColorWar.LocalRivals.v2';
 const districts=['PK','NG','IN','BD','KE','TZ','GH','ET','EG','ZA','ID','PH'];
 const country={PK:'Pakistan',NG:'Nigeria',IN:'India',BD:'Bangladesh',KE:'Kenya',TZ:'Tanzania',GH:'Ghana',ET:'Ethiopia',EG:'Egypt',ZA:'South Africa',ID:'Indonesia',PH:'Philippines'};
 const tiers=[{id:'bronze',rank:3,name:'Bronze Medal'},{id:'silver',rank:2,name:'Silver Medal'},{id:'gold',rank:1,name:'Gold Medal'}];
 const rivals=['SamiLine','AviM','Naya','TolaWave','RafiQ','Nilo','MikaLane','AyaDot','ZeeP','KemiSun','Nomi','JaiBrush','DaniRow','Luma','AriT','Tari','RumiDeck','KosiMint','NaviO','MiloK','AyoInk','IraWave','MiraQ','Ishi','RinBlue','TimiRay','SamDock','Mahi','OlaJ','ZuriL'];
 const cleared=()=>({region:'PK',rounds:0,wins:0,points:0});
 function parse(txt){try{const s=JSON.parse(txt);if(s&&districts.includes(s.region)&&['rounds','wins','points'].every(k=>Number.isSafeInteger(s[k])&&s[k]>=0)&&s.wins<=s.rounds&&s.points===3*s.wins)return {...s,...(Array.isArray(s.claimed)?{claimed:tiers.map(t=>t.id).filter(id=>s.claimed.includes(id))}:{})};}catch{}return cleared();}
 let state=cleared();try{state=parse(localStorage.getItem(key));}catch{}
 const save=()=>{try{localStorage.setItem(key,JSON.stringify(state));return true;}catch{return false;}};
 const claims=()=>state.claimed||[];
 const claimedMedal=()=>tiers.slice().reverse().find(t=>claims().includes(t.id));
 const canClaim=(t,self)=>!!self&&self.rank<=t.rank&&!claims().includes(t.id);
 function claim(t){
  const held=state,latest=parse(localStorage.getItem(key));
  const best=latest.rounds>=held.rounds?latest:held;
  state={...best,claimed:[...new Set([...(latest.claimed||[]),...(held.claimed||[])])]};
  if(!canClaim(t,ranking().self)) {render('cwr-back');return;}
  state={...state,claimed:[...state.claimed,t.id]};
  if(save()){
   updateReminder();render('cwr-claim-'+t.id,t.name+' collected.');
  }else{
   state=held;render('cwr-claim-'+t.id,'Reward could not be saved. Try again.');
  }
 }
 let own='You';try{const s=localStorage.getItem('PlayerName_EN');if(s){const safe=s.trim().replace(/^"|"$/g,'');if(safe)own=safe.slice(0,24);}}catch{}
 const base=new URL('.',document.currentScript.src);
 const img=(name)=>new URL('rank-art/'+name+'.webp',base).href;
 const chrome=(name)=>new URL('rank-chrome/'+name+'.png',base).href;
 function flag(code){
  const el=document.createElement('img');el.src=new URL('rank-flags/'+code.toLowerCase()+'.svg',base);
  el.className='cwr-flag';el.alt=country[code];el.dataset.flag=code;return el;
 }
 function art(name,cl){const e=document.createElement('img');e.src=chrome(name);e.alt='';e.className=cl||'';return e;}
 const root=document.createElement('div');
 root.id='cw-local-rivals';root.hidden=true;
 root.innerHTML='<button id="cw-rival-open" type="button" aria-haspopup="dialog"><span>Rivals</span></button><div id="cw-rival-overlay" hidden></div>';
 const style=document.createElement('link');style.rel='stylesheet';style.href=new URL('colorwar-local-rivals.css',base);document.head.append(style);document.body.append(root);
 const open=root.querySelector('#cw-rival-open'),panel=root.querySelector('#cw-rival-overlay');
 const dot=art('notification','cwr-dot');dot.hidden=true;open.append(dot);
 let reminder=null;
 function updateReminder(){
  const any=tiers.some(t=>canClaim(t,ranking().self));
  if(any===reminder)return;
  reminder=any;dot.hidden=!any;open.classList.toggle('cwr-attention',any);
  open.setAttribute('aria-label',any?'Rivals, rewards available':'Rivals');
 }
 const titles={rank:'Regional Rivals',progress:'Rank Progress',region:'Choose Flag',empty:'Offline',events:'Activities'};
 let screen='rank', listTop=0, activityBack=null;
 function icon(name,cls){const el=document.createElement('img');el.src=img(name);el.alt='';if(cls)el.className=cls;return el;}
 function ranking(){
  const items=rivals.map((n,i)=>({n,region:districts[(i*5+3)%12],p:({KosiMint:30,Nomi:27,Mahi:24})[n]??(1+(i*7)%24),me:false}));
  if(state.rounds)items.push({n:own,region:state.region,p:state.points,me:true});
  items.sort((a,b)=>b.p-a.p||Number(b.me)-Number(a.me)||a.n.localeCompare(b.n));
  const ranked=items.map((item,i)=>({...item,rank:i+1}));
  return {ranked,self:ranked.find(v=>v.me)};
 }
 function makeText(tag,cls,txt){const e=document.createElement(tag);if(cls)e.className=cls;e.textContent=txt;return e;}
 function render(focusId,announcement=''){
  activityBack=null;
  const {ranked,self}=ranking();
  if(screen==='rank'&&!ranked.length)screen='empty';
  panel.innerHTML='<section class="cwr-sheet" role="dialog" aria-modal="true" aria-labelledby="cw-rival-heading" tabindex="-1"><header class="cwr-head"><h2 id="cw-rival-heading"></h2><button id="cw-rival-close" type="button" aria-label="Close">Close</button></header><div class="cwr-view"></div></section>';
  panel.querySelector('h2').textContent=titles[screen];
  const head=panel.querySelector('.cwr-head'),view=panel.querySelector('.cwr-view');
  panel.querySelector('#cw-rival-close').onclick=()=>hide();
  const back=(focus)=>{screen='rank';render(focus);};
  if(screen!=='rank'&&screen!=='empty'){
   const btn=makeText('button','cwr-back','Back');btn.type='button';btn.id='cwr-back';btn.setAttribute('aria-label','Back to Regional Rivals');btn.onclick=()=>{if(screen==='events'&&activityBack?.())return;back(screen==='region'?'cwr-region':screen==='events'?'cwr-events':'cwr-progress');};head.prepend(btn);
  }
  if(screen==='rank'){
   view.classList.add('cwr-main');
   view.innerHTML='<div class="cwr-tag">Game Rivals</div><div class="cwr-podium" aria-label="Top three"></div><ol class="cwr-list" aria-label="Regional Rivals"></ol><button type="button" class="cwr-progress-btn" id="cwr-progress"><strong>Rank Progress</strong></button><footer class="cwr-you"><div><strong>YOU</strong></div><button type="button" id="cwr-region" class="cwr-region-btn"></button><strong class="cwr-best"></strong></footer>';
   const podium=view.querySelector('.cwr-podium'),ol=view.querySelector('ol'),foot=view.querySelector('footer');
   for(const rank of [2,1,3]){
    const x=ranked[rank-1];if(!x)continue;
    const p=document.createElement('div');p.dataset.rank=rank;p.className='cwr-pod'+(x.me?' cwr-self-pod':'');
    p.setAttribute('aria-label','Rank '+rank+': '+(x.me?'YOU':x.n)+', '+x.p+' points');
    const medal=icon(({1:'gold',2:'silver',3:'bronze'})[rank]+'-badge','cwr-rank-medal');
    const mark=document.createElement('div');mark.className='cwr-podium-mark';mark.append(flag(x.region),medal,makeText('b','cwr-rank-n',rank));
    p.append(mark,makeText('strong','',x.me?'YOU':x.n),makeText('span','',x.p+' pts'));podium.append(p);
   }
   for(const x of ranked.slice(3)){
    const row=document.createElement('li');row.className=x.me?'cwr-my-row':'';row.value=x.rank;
    row.append(makeText('b','cwr-position',String(x.rank)),flag(x.region),makeText('b','cwr-name',x.me?'YOU':x.n),makeText('b','cwr-score',String(x.p)));ol.append(row);
   }
   ol.scrollTop=listTop;ol.addEventListener('scroll',()=>{listTop=ol.scrollTop;},{passive:true});
   const progress=view.querySelector('#cwr-progress');progress.prepend(icon('chest-open'));
   progress.onclick=()=>{screen='progress';render('cwr-back');};
   const region=view.querySelector('#cwr-region');
   region.append(flag(state.region),makeText('span','','Change Flag'));
   region.setAttribute('aria-label','Choose Flag: '+country[state.region]);
   region.onclick=()=>{screen='region';render('cwr-choice-'+state.region);};
   const equipped=claimedMedal();
   if(equipped){const medal=icon(equipped.id+'-badge','cwr-owned');medal.alt=equipped.name;foot.firstElementChild.append(medal);}
   if(tiers.some(t=>canClaim(t,self)))progress.append(art('notification','cwr-dot'));
   if(window.CWLocalEventsUI){
    const events=makeText('button','cwe-open','Activities');events.type='button';events.id='cwr-events';
    events.onclick=()=>{screen='events';render('cwr-back');};view.append(events);
   }
   foot.querySelector('.cwr-best').textContent='Best: '+(self?self.p:'—');
   foot.querySelector('.cwr-best').title=self?('Rank '+self.rank):'Play a battle to place';
  } else if(screen==='events'){
   panel.querySelector('.cwr-sheet').classList.add('cwe-sheet');
   view.classList.add('cwe-view');
   window.CWLocalEventsUI.render(view,icon,{
    setTitle:title=>{head.querySelector('h2').textContent=title;},
    setBack:fn=>{activityBack=fn;},close:()=>hide(),
   });
  } else if(screen==='region'){
   view.classList.add('cwr-sub');
   const grid=document.createElement('div');grid.className='cwr-grid';
   for(const code of districts){
    const btn=document.createElement('button');btn.className='cwr-choice';btn.type='button';btn.id='cwr-choice-'+code;btn.dataset.code=code;btn.setAttribute('aria-pressed',String(code===state.region));btn.setAttribute('aria-label',country[code]);btn.append(flag(code),makeText('b','',country[code]));
    btn.onclick=()=>{state.region=code;save();back('cwr-region');};grid.append(btn);
   }
   view.append(grid,makeText('p','cwr-caption','Your flag is shown on the board. It does not change your language or score.'));
  } else if(screen==='progress'){
   view.classList.add('cwr-sub');
   const stages=document.createElement('div');stages.className='cwr-stages';
   for(const t of tiers){
    const done=claims().includes(t.id),ready=canClaim(t,self),stage=document.createElement('article');
    const status=makeText(ready?'button':'span','cwr-status'+(ready?' cwr-ready':''),done?'Claimed':ready?'Claim':'Locked');
    if(ready){status.type='button';status.id='cwr-claim-'+t.id;status.setAttribute('aria-label','Claim '+t.name);status.onclick=()=>{try{claim(t);}catch{render(status.id,'Reward could not be saved. Try again.');}};}
    stage.append(icon(t.id+'-badge'),makeText('strong','cwr-target','#'+t.rank+' '+t.name),icon(done?'chest-open':ready?'chest-gold':'chest-closed','cwr-chest-pic'),status);
    stages.append(stage);
   }
   view.append(stages,makeText('p','cwr-caption',self?'Your rank: '+self.rank+'  ·  '+self.p+' points':'Finish a regular battle to appear on the board.'));
  } else {
   view.classList.add('cwr-sub','cwr-empty');
   const best=document.createElement('div');best.className='cwr-best-card';
   best.append(icon('trophy-small'),makeText('b','','Your Best'),makeText('b','',state.rounds?state.points:'—'));
   view.append(icon('offline-mark','cwr-empty-logo'),makeText('p','cwr-empty-label','No Rivals Available'),best);
   const done=makeText('button','cwr-return','Back to Play');done.type='button';done.onclick=()=>hide();view.append(done);
  }
  if(announcement){const status=makeText('p','cwr-caption cwr-confirm',announcement);status.setAttribute('role','status');view.append(status);}
  if(focusId){(panel.querySelector('#'+focusId)||panel.querySelector('#cw-rival-close')).focus({preventScroll:true});}
 }
 const hide=(restoreFocus=true)=>{const wasOpen=!panel.hidden;panel.hidden=true;if(wasOpen&&restoreFocus&&!root.hidden)open.focus({preventScroll:true});};
 open.onclick=()=>{screen='rank';listTop=0;panel.hidden=false;render('cw-rival-close');};
 panel.addEventListener('click',e=>{if(e.target===panel)hide()});
 panel.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();if(screen==='rank'||screen==='empty')hide();else panel.querySelector('.cwr-back').click();}
 else if(e.key==='Tab'){
  const f=[...panel.querySelectorAll('button:not([disabled])')];if(!f.length)return;
  const i=f.indexOf(document.activeElement);e.preventDefault();f[(i+(e.shiftKey?f.length-1:1))%f.length].focus();
 }});

 let previous=0,run=0,participated=false;
 function sync(){
   const wasm=window.unityInstance?.Module?.asm; if(!wasm?.cwLocalCurrentMode)return;
   let r=wasm.cwLocalRun.value>>>0; const done=wasm.cwLocalCompleted.value>>>0;
   if(r!==run){run=r;participated=false;}
   if(run&&!done || (run&&done!==run)){if(wasm.cwMoveInput?.value===1)participated=true;}
   if(done&&done!==previous){previous=done;if(participated&&done===run&&[1,2].includes(wasm.cwLocalResultMode.value)){
    state.rounds+=1;if(wasm.cwLocalVictory.value){state.wins+=1;state.points+=3;}save();updateReminder();if(!panel.hidden)render();
   }}
   const show=!!(wasm.cwLocalLobby.value||wasm.cwLocalResultVisible.value);
   if(!show)hide(false);root.hidden=!show;
 }
 updateReminder();
 window.addEventListener('storage',e=>{if(e.key!==key)return;state=parse(e.newValue);updateReminder();if(!panel.hidden)render(document.activeElement?.id);});
 const sweep=setInterval(sync,125);window.addEventListener('pagehide',()=>clearInterval(sweep),{once:true});sync();
})();
