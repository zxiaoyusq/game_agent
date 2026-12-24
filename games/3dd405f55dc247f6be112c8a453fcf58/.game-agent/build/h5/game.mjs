import {createCore,loadResource} from './core.mjs';
import {loadArt,originalBase} from './art.mjs';
import {loadEffects,loadGuide,loadRig} from './effects.mjs';
import {drawLesson,drawHintEdge,clamp} from './tutorial-view.mjs';

const $=id=>document.getElementById(id);
const el=(name,cls,text)=>{const node=document.createElement(name);if(cls)node.className=cls;if(text!=null)node.textContent=text;return node;};
const canvas=$('board'),ctx=canvas.getContext('2d');
const app=$('app'),overlay=$('overlay'),dialog=$('dialog'),targets=$('targets');
const SAVE='savanna-pair-trail:1.37.02:local-v1';
const artStats={input:0,lines:0,completedMoves:0};
let art, effects,guide,call, cfg, state, profile, dict, locale, scene, renderDirty=true;
let paused=null, time=0, previousTime=0, flight, drift, shake, upgrade, hinted, released, modalReturn;
let clickCount=0, boardSignature='', lastHud='', initialized=false, recentPrize, saveUnavailable=false;
let music, bombScene, fieldFx, touchFx, settings, lessonSince, handSince, hintSince;
let idleSince, idleCueShown, gift, pendingHintGift, chestFx, chestView, uiCue, panelFx, lastTree, mapFocus=1;
let rocketCuePending=false, tipsTimer;
let walletFx;
const walletKeys=['gems','coins','keys'];
const chestRigs={};
const uiNow=()=>performance.now()/1000;
const motion={};
const liveFuses=new Map();
// 每次配对单独保存动画快照，播放结束时只清理画面，不再修改棋盘。
const clears=[];
let outcomeAt=null;
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
const sounds=new Map();
const soundRoot='defold/sources/game/sounds/';
function play(name) {
  if(!profile.options.is_sound) return;
  let audio=sounds.get(name);
  if(!audio) {audio=new Audio(soundRoot+(name.startsWith('chest_')?'both/':'game/')+name+'.ogg'); audio.volume=.55;sounds.set(name,audio);}
  audio.currentTime=0; audio.play().catch(()=>{});
}
function updateMusic() {
  if (!profile.options.is_music || document.hidden) {music?.pause();return;}
  music??=new Audio(soundRoot+'both/music_1.ogg'); music.loop=true;music.volume=.26;
  music.play().catch(()=>{});
}
function saved() {
  try { const payload=JSON.parse(localStorage.getItem(SAVE));return payload?.version===1?payload.data:null; }
  catch { return null; }
}
function persist() {
  try { localStorage.setItem(SAVE,JSON.stringify({version:1,data:call('save')})); }
  catch { if(!saveUnavailable) {$('announce').textContent='Local storage is unavailable. Progress will stay in this tab.';saveUnavailable=true;} }
  const next=call('profile');
  if(profile&&walletKeys.some(key=>profile.wallet[key]!==next.wallet[key]))walletFx={from:profile.wallet,at:uiNow()};
  profile=next;
}
function tr(key,fallback,params={}) {
  return (dict[locale]?.[key] ?? dict.en[key] ?? fallback).replace(/%\{([^}]+)\}/g,(_,k)=>params[k]??'');
}
function button(id,label,icon,fn,kind='',disabled=false) {
  const b=el('button','ui '+kind); b.type='button'; b.id=id;b.disabled=disabled;b.setAttribute('aria-label',label);
  if(icon) b.append(art.buttonIcon(icon)); b.append(el('span','',label)); b.addEventListener('click',fn);return b;
}
function announce(text) {$('announce').textContent=text;}
function titleFor(s) {return s.col===0?tr('txt_level_tutor','Tutorial'):tr('txt_level','Level %{count}',{count:s.amount});}
function trackLesson(next) {
  if(next.lessonSerial!==state?.lessonSerial)lessonSince=time;
  if(next.handSerial!==state?.handSerial)handSince=time;
  if(next.hint?.join()!==state?.hint?.join())hintSince=time;
  motion.lesson=next.lesson?.done?0:next.lesson?.step??0;
  motion.lessonDone=!!next.lesson?.done;
  motion.examples=motion.lesson?Object.keys(next.lesson.examples).length:0;
  motion.hintEmitters=(hinted??next.hint)?.length===2?4:0;
}
function refresh(next=call('state')) {
  if(next.layout!==state?.layout) fitBoard(next);
  trackLesson(next);state=next;renderDirty=true;
  if (scene==='game') {updateTargets();updateHud();}
}
function center(x,y){const p=positions[y-1][x-1];return [p.x,1080-p.y];}
let positions;
let insetX=0,insetY=0,compact=false,viewWidth=0,viewHeight=0,ratio=1;
const outer=c=>c.x===1||c.x===12||c.y===1||c.y===8;
// 只在换关时选择视口。没有外圈机关的关卡放大中间十列，仍给外圈连线留出空间。
// 中途消除外圈方块不会改变视口，贴图、触控和原动画使用同一坐标系。
function fitBoard(next) {
  compact=next.mode===0||!next.board.some(c=>outer(c)&&(c.tile||c.cell===0||c.cell>=3));
  viewWidth=compact?1180:1368;
  viewHeight=compact?808:992;
  insetX=viewWidth/2-787.5;
  insetY=viewHeight/2-564;
  app.style.setProperty('--board-ratio',compact?'1.54':'1.42');
  // 大屏用更清晰的画布，小屏避免无意义的显存开销。
  ratio=window.innerWidth*window.devicePixelRatio>viewWidth*1.12?1.5:1;
  canvas.width=viewWidth*ratio;
  canvas.height=viewHeight*ratio;
  targets.style.setProperty('--cell-w',10500/viewWidth+'%');
  targets.style.setProperty('--cell-h',11200/viewHeight+'%');
  boardSignature='';
}
// 可点击区域与画面共用同一个位置。传送带换格时，跟随的是牌本身。
function placeTarget(node,x,y,scale=1) {
  node.style.left=(x+insetX)*100/viewWidth+'%';
  node.style.top=(y+insetY)*100/viewHeight+'%';
  node.style.pointerEvents=scale<=.03?'none':'';
}
function updateTargets() {
  const tiles=state.board.flatMap(c=>c.tile?[c.tile]:[]);
  const key=tiles.map(t=>`${t.id}:${t.x}:${t.y}:${t.effect}:${t.frame}`).join('|');
  if(key!==boardSignature && !flight) {
    const restore=targets.contains(document.activeElement)?document.activeElement.dataset.tileId:null;
    boardSignature=key;
    targets.replaceChildren(...tiles.map(tile=>{
      const t=el('button','target');
      t.type='button';
      placeTarget(t,...tilePose(tile));
      t.dataset.tileId=tile.id;t.dataset.x=tile.x;t.dataset.y=tile.y;
      t.setAttribute('aria-label',`${tile.effect===43?'Covered tile':tile.effect===42?'Frozen tile':tile.frame.replaceAll('_',' ')} · ${tile.y}, ${tile.x}`);
      // 按下后即使牌继续滑动，松开时也只激活按下的这一张。
      t.addEventListener('pointerdown',e=>{
        if(e.isTrusted&&drift?.moving.has(tile.id)&&!t.hasPointerCapture(e.pointerId))t.setPointerCapture(e.pointerId);
      });
      t.addEventListener('click',()=>select(tile.id));return t;
    }));
    if(restore) targets.querySelector(`[data-tile-id="${restore}"]`)?.focus({preventScroll:true});
  }
  targets.dataset.status=state.status;
  targets.dataset.layout=state.layout;
  targets.dataset.moves=state.moves;
  targets.dataset.tiles=tiles.length;
  targets.setAttribute('aria-busy',String(Boolean(flight||outcomeAt!==null)));
  for(const node of targets.children){
    const id=+node.dataset.tileId;
    node.setAttribute('aria-pressed',String(id===state.selected));
    const move=drift?.moving.get(id);
    if(move)move.node=node;
  }
}
function mini(name, size=72,col) {
  const c=el('canvas'); c.width=c.height=size;c.setAttribute('aria-hidden','true');
  art.frame(c.getContext('2d'),name,size/2,size/2,size,size,0,undefined,col);return c;
}
function nav() {
  $('topnav').replaceChildren(
    button('map-button','Trail map','map_badge',()=>scene==='game'?modal('pause'):showMap()),
    button('collection-button','Collection','collection_badge',()=>modal('collection')),
    button('settings-button','Settings','settings',()=>modal('settings')));
}
function updateHud() {
  const timed=state.mode===2, value=timed?Math.max(0,Math.floor(state.time)):state.score;
  const pct=Math.max(0,Math.min(100,100*(timed?state.time:state.bar)/state.range.max));
  $('hudValue').textContent=timed?`${value}s`:String(value);
  $('hudFill').style.width=`${pct}%`;
  $('hudLevel').textContent=titleFor(state);
  $('hudLevel').title=state.col===0?'Tutorial':tr('txt_collection','Stage')+' '+state.col+' · '+state.stage+'/'+state.stages;
  $('hudFill').classList.toggle('time',timed);
  const mult=state.award?.mult??0;
  $('hudPart').textContent=mult>1?mult+'× COMBO':state.stages>1?state.stage+'/'+state.stages:'';
  $('hudValue').dataset.raw=timed?state.time:state.score;
  $('hudValue').setAttribute('aria-label',(timed?'Time left ':'Score ')+value);
  const key=[state.mode,state.stage,state.rocketAvailable,profile.wallet.hints,profile.wallet.rockets,locale].join(':');
  if(lastHud===key)return;
  lastHud=key;
  // 保留按钮名和事件入口，把道具与暂停统一排进顶栏，给触控棋盘留空间。
  const boost=(id,label,icon,fn,count)=>{
    const node=button(id,label,icon,fn,'boost');
    node.lastChild.textContent=count;
    node.setAttribute('aria-label',label+' · '+count);
    return node;
  };
  $('hudValue').parentElement.firstElementChild.replaceWith(art.buttonIcon(timed?'clock':'star_on'));
  $('hudPause').replaceChildren(button('pause-button',tr('txt_pause','Pause'),'pause',()=>modal('pause')));
  $('tools').replaceChildren(
    ...(state.mode===0?[]:[boost('hint-button','Hint','hint',hintClicked,profile.wallet.hints)]),
    ...(state.rocketAvailable?[boost('rocket-button','Rocket','rocket',rocketClicked,profile.wallet.rockets)]:[]));
}
function initHud() {
  const slot=(id,cls)=>{const node=el('div',cls);node.id=id;return node;};
  const track=slot('hudTrack','track'), stat=el('div','stat badge');
  track.append(slot('hudFill','fill'),art.buttonIcon('star_on'),slot('hudPart','combo'));
  stat.append(art.buttonIcon('star_on'),slot('hudValue'));
  $('hud').replaceChildren(slot('hudPause'),slot('hudLevel','badge'),track,stat,slot('tools','tools'));
}
function swapScene(name) {
  scene=name;
  app.dataset.scene=name;
  for(const id of ['hud','stage']) $(id).hidden=name!=='game';
  $('lobby').hidden=name!=='map';
  $('boot').hidden=true;
}
function start(col,num,startPrompt=true) {
  closeModal(); call('start',col,num); persist();
  clearCue();
  flight=drift=shake=hinted=bombScene=fieldFx=touchFx=outcomeAt=pendingHintGift=gift=null;
  clears.length=0;
  liveFuses.clear();
  idleCueShown=false;
  rocketCuePending=col===1&&profile.progress[1].amount_lvl+1===settings.rocket&&!stepDone(8);
  Object.keys(motion).forEach(k=>delete motion[k]);
  released=false; boardSignature='';lastHud=''; state=null; lessonSince=handSince=hintSince=idleSince=time;
  swapScene('game');nav();refresh();
  if(startPrompt) modal('start');else releaseBoard();
}
function releaseBoard() {
  closeModal();released=true;idleSince=time;updateMusic();play('game_plates_appear');
  fieldFx={kind:'enter',start:time,end:time+cfg.SCR_TRANSITION_TIME};renderDirty=true;
}
function clearCue(){
  if(uiCue){uiCue.canvas.remove();uiCue.node.classList.remove('guided');uiCue=null;}
  motion.uiCue=null;
}
function cue(node,delay=0,kind='finger'){
  if(!node||node.disabled)return;
  clearCue();
  const c=el('canvas','ui-finger');c.width=170;c.height=145;c.setAttribute('aria-hidden','true');c.hidden=true;
  node.append(c);uiCue={node,canvas:c,at:uiNow()+delay,kind};
}
function updateCue(){
  if(!uiCue)return;
  const {node,canvas,at,kind}=uiCue;
  if(!node.isConnected){clearCue();return;}
  const age=uiNow()-at;
  if(age<0)return;
  canvas.hidden=false;node.classList.add('guided');motion.uiCue=node.id||'card-'+node.dataset.card;
  const c=canvas.getContext('2d');c.clearRect(0,0,170,145);
  const slide=kind==='swipe'?(1-Math.cos(Math.PI*age))*.5:0;
  guide?.draw(c,28+slide*61,25,reduced.matches ? .2 : age,kind==='swipe'?'swipe':'finger_tap');
}
function addPanelFx(kind,delay=0){
  const canvas=el('canvas','panel-fx');canvas.width=420;canvas.height=250;canvas.setAttribute('aria-hidden','true');dialog.prepend(canvas);
  const draws=effects.effect(kind,210,119);
  panelFx={canvas,draws,at:uiNow()+delay,end:Math.max(0,...draws.map(p=>p.start+p.life))};
}
function updatePanelFx(){
  if(!panelFx)return;
  const {canvas,draws,at,end}=panelFx, age=uiNow()-at;
  if(age<0)return;
  if(age>=end||!canvas.isConnected){canvas.remove();panelFx=null;return;}
  const c=canvas.getContext('2d');c.clearRect(0,0,420,250);
  if(!reduced.matches)effects.draw(c,draws,age);
}
function walletRow(){
  const row=el('div','wallet');
  for(const [key,icon] of [['gems','gem'],['coins','coin'],['keys','key_icon']]){
    const item=el('span','wallet-piece');item.dataset.wallet=key;
    const before=walletFx&&uiNow()-walletFx.at<.55?walletFx.from[key]:profile.wallet[key];
    item.append(art.buttonIcon(icon),el('b','',before));row.append(item);
  }
  return row;
}
function updateWallet(){
  if(!walletFx)return;
  const f=reduced.matches?1:clamp((uiNow()-walletFx.at)/.55);
  const nodes=(paused?dialog:$('lobby')).querySelectorAll('[data-wallet]');
  for(const node of nodes){
    const k=node.dataset.wallet,from=walletFx.from[k],to=profile.wallet[k];
    node.classList.toggle('wallet-changing',from!==to&&f<1);
    node.querySelector('b').textContent=Math.round(from+(to-from)*(1-(1-f)**3));
  }
  if(f===1)walletFx=null;
}
const regionNames=['','','',''];
function showMap() {
  closeModal();clearCue();swapScene('map');nav();profile=call('profile');
  const newlyOpened=lastTree!=null&&profile.last>lastTree;
  lastTree=profile.last;mapFocus=Math.max(1,Math.min(profile.options.lvl_col,profile.last));
  const lobby=$('lobby');lobby.replaceChildren(el('h2','','Choose a trail'));
  lobby.append(el('p','','Follow the acacias. Match pairs and fill your field journal.'));
  const cards=el('div','regions');
  for(let col=1;col<profile.catalog.length;col++) {
    const prg=profile.progress[col], accessible=col<=profile.last && (col===1?profile.tutorial:true);
    const b=el('button','region');b.type='button';b.disabled=!accessible;b.dataset.active=String(accessible&&col===profile.options.lvl_col);
    b.id='region-'+col;b.style.setProperty('--region',col);if(newlyOpened&&col===lastTree)b.classList.add('tree-unlocked');
    const tree=el('canvas');tree.width=tree.height=176;const c=tree.getContext('2d');
    art.frame(c,'tree_'+col,88,84,166,166,0,['trees','main_tree_'+(col+1)]);
    art.frame(c,accessible?(prg.amount_lvl>=profile.catalog[col+1]?'map_complete':'map_selected'):'map_locked',147,141,45);
    b.append(tree,el('span','eyekicker',tr('txt_map_stage','Stage %{count}',{count:col})),
      el('strong','',tr('txt_map_tree_'+col,regionNames[col]||'Trail '+col)),
      el('span','',accessible?tr('txt_level','Level %{count}',{count:prg.amount_lvl+1}):tr('txt_map_locked','Revive the previous Tree').replace('\n',' ')));
    b.addEventListener('click',()=>start(col,prg.current_num));cards.append(b);
  }
  const buttons=el('div','actions');buttons.append(button('tutorial-button',tr('txt_level_tutor','Tutorial'),'info',()=>start(0,1)));
  if(profile.tutorial) buttons.append(button('chest-button','Trail chest','chest_badge',()=>modal('chest')));
  buttons.append(button('map-continue',tr('txt_main_play','Play'),'play',()=>{
    const col=Math.min(profile.options.lvl_col,profile.last)||1;
    if(profile.tutorial) start(col,profile.progress[col].current_num); else start(0,1);
  },'primary'));
  lobby.append(cards,buttons,walletRow());
  let pointer, suppressClickUntil=0;
  cards.addEventListener('click',event=>{
    if(uiNow()<suppressClickUntil&&event.detail){event.preventDefault();event.stopImmediatePropagation();}
  },{capture:true});
  cards.addEventListener('pointerdown',e=>{pointer=e.clientX;suppressClickUntil=0;});
  cards.addEventListener('pointercancel',()=>{pointer=undefined;});
  cards.addEventListener('pointerup',e=>{
    if(pointer==null||Math.abs(e.clientX-pointer)<35||!profile.tutorial){pointer=undefined;return;}
    mapFocus=Math.max(1,Math.min(profile.last,mapFocus+Math.sign(pointer-e.clientX)));pointer=undefined;
    clearCue();for(const entry of cards.children)entry.dataset.active=String(entry.id===`region-${mapFocus}`);
    call('settings','lvl_col',mapFocus);persist();
    suppressClickUntil=uiNow()+.4;
  });
  if(newlyOpened)cue($('region-'+lastTree),2,'swipe');
  else if(!stepDone(4)&&profile.wallet.chest_slots[0])cue($('chest-button'));
  else if(!stepDone(4)&&profile.tutorial&&mapFocus===1)cue($('region-1'));
  else if(stepDone(4)&&!stepDone(5))cue($('chest-button'));
}
function closeModal() {
  if(!paused) return;
  clearCue();clearTimeout(tipsTimer);panelFx=null;paused=null;overlay.hidden=true; app.inert=false;chestView=null;
  if(scene==='game'){call('pause',false);refresh();idleSince=time;}
  if(modalReturn?.isConnected) modalReturn.focus({preventScroll:true});
}
function modal(name) {
  if(!paused) modalReturn=document.activeElement;
  if (scene==='game') {call('pause',true);refresh();}
  paused=name;renderDirty=true; overlay.hidden=false;app.inert=true;dialog.classList.toggle('wide',name==='collection');
  clearCue();clearTimeout(tipsTimer);panelFx=null;chestView=null;dialog.dataset.scene=name;
  dialog.replaceChildren();
  const label=(title,icon)=>{
    if(icon){const artIcon=art.buttonIcon(icon);artIcon.classList.add('icon-lg');dialog.append(artIcon);}
    const h=el('h2','',title);h.id='dialog-title';dialog.append(h);
  };
  const paragraph=text=>dialog.append(el('p','',text));
  const list=(...buttons)=>{const row=el('div','actions');row.append(...buttons);dialog.append(row);};
  const action=(id,text,icon,fn,kind,disabled)=>button(id,text,icon,fn,kind,disabled);
  const back=()=>action('close-modal',tr('txt_btn_back','Back'),'back',closeModal);
  const restart=()=>action('restart-level',tr('txt_btn_restart','Restart'),'shuffle',()=>start(state.col,state.num));
  const quit=()=>action('quit-level',tr('txt_btn_menu','Main menu'),'map_badge',showMap);
  if(name==='start') {
    if (state.mode===0) {
      const pack=el('div','welcome');
      pack.append(mini('egg_12',104),mini('00_monster_01',144),mini('egg_14',104));
      // 复用大厅字标，离线版也沿用打包器解析后的地址。
      dialog.append(pack,document.querySelector('.brand .wordmark').cloneNode());
    }
    label(titleFor(state),state.mode===0?null:state.mode===2?'clock':'map_badge');
    paragraph(state.mode===0?tr('txt_tutor_rules','Find two identical tiles that can be connected with three or fewer straight lines.'):tr('txt_start_collection','STAGE %{count} - Level %{count1}',{count:state.col,count1:state.amount})+(state.range.hard===1?' · '+tr('txt_start_hard','Hard'):''));
    list(action('start-level',tr('txt_btn_play','Play'),'play',releaseBoard,'primary'));
  } else if(name==='pause') {
    label(tr('txt_pause','Pause'),'pause');paragraph(titleFor(state));
    list(action('resume-level',tr('txt_btn_continue','Continue'),'play',closeModal,'primary'),restart(),quit());
    list(action('pause-collection','Collection','collection_badge',()=>modal('collection')),
      action('pause-settings','Settings','settings',()=>modal('settings')));
  } else if(name==='settings') {
    label('Settings','settings');
    const toggle=(k,text,icon)=>action(k,text+': '+(profile.options[k]?'ON':'OFF'),icon,()=>{
      call('settings',k,!profile.options[k]);persist();updateMusic();modal('settings');
    });
    paragraph('Safari Tiles');
    list(toggle('is_sound','Sound','sound'),toggle('is_music','Music','music'),action('change-language',locale==='en'?'Русский':'English','info',()=>{
      locale=locale==='en'?'ru':'en';document.documentElement.lang=locale;call('settings','lang',locale);persist();
      if(scene==='game'){lastHud='';updateHud();}else showMap();modal('settings');
    }),back());
    // 把原作署名与本版标题分开，保留原作及开发者信息。
    dialog.append(el('small','origin-credit','Original game: Monster Duo — PotatoJam'));
  } else if(name==='collection') {
    label('Field journal','collection_badge');paragraph(`${profile.wallet.gems} gems · ${profile.wallet.coins} coins · ${profile.wallet.keys} keys`);
    const col=Math.max(1,Math.min(profile.options.lvl_col,profile.last));
    const cards=el('div','cards');
    for (const card of profile.cards.filter(c=>c.col===col)) {
      const b=el('button','card');b.type='button';b.dataset.card=card.num;
      const allowed=card.lvl<card.max&&(card.free>0||(Number.isFinite(card.cost)&&card.cost<=profile.wallet.gems));
      b.disabled=!allowed;
      b.classList.toggle('card-new',card.free>0);
      const c=mini(card.frame,96,card.col);
      if(upgrade?.id===card.num){c.animate([{transform:'scale(.7)'},{transform:'scale(1.1)'},{transform:'scale(1)'}],{duration:350});upgrade=null;}
      b.append(c,el('span','',card.free?`×${card.free} free`:card.lvl===card.max?'MAX':`${card.cost??'—'} gems`));
      b.addEventListener('click',()=>{
        if(!call('upgrade',card.col,card.num))return;
        upgrade={id:card.num};play('monster_change');
        const wasLast=profile.last;persist();
        const first=card.col===1&&card.lvl===0&&profile.cards.filter(c=>c.col>0&&c.lvl>0).length===1;
        modal('collection');
        if(first&&wasLast===profile.last)tipsTimer=setTimeout(()=>modal('tips'),reduced.matches?0:370);
      });cards.append(b);
    }
    dialog.append(cards);list(back());
    if(!stepDone(2)){
      const target=cards.querySelector('.card-new:not(:disabled)');
      if(target){const tip=el('p','journal-tip','Select the highlighted card to add it to your journal.');cards.before(tip);cue(target);}
    }
  } else if(name==='tips') {
    label('Field journal','collection_badge');
    paragraph(tr('txt_monster_tips','Collect all the monsters to revive the tree.'));
    const strip=el('div','tips-strip');
    strip.append(mini('01_monster_01',100),mini('play_icon_convey',72),mini('acacia',120));
    dialog.append(strip);addPanelFx('tips');
    const confirm=action('ack-tips',tr('txt_tutorial_got_it','Got it'),'check',()=>modal('collection'),'primary',true);
    list(confirm);tipsTimer=setTimeout(()=>{if(paused==='tips'){confirm.disabled=false;confirm.focus({preventScroll:true});}},1100);
  } else if(name==='won') {
    label(tr('txt_complete','Level cleared!'),'reward_leaf');
    const stars=el('div','stars');for(let i=1;i<=3;i++)stars.append(art.buttonIcon(i<=state.win.stars?'star_on':'star_off'));dialog.append(stars);
    paragraph(state.mode===0?tr('txt_tutor_clear','Clear the table'):`${titleFor(state)} · ${state.mode===2?`${Math.max(0,Math.ceil(state.time))}s remaining`:`${state.score} points`}`);
    if(state.win.chest) paragraph('Trail chest earned'+(state.win.stars===3?' · one lock removed.':'.'));
    list(action('claim-level',state.mode===0?tr('txt_got_it','Got it'):tr('txt_btn_reward','Next'),'check',()=>{
      if(!call('claim'))return;
      persist();showMap();
    },'primary'));
  } else if(name==='chest') {
    if(!chestFx){call('check_keys');persist();}
    const slot=profile.wallet.chest_slots[0];
    label('Trail chest','chest_badge');
    const display=chestFx??slot;
    if(display){
      const picture=el('canvas','chest-rig');picture.width=420;picture.height=215;picture.setAttribute('aria-hidden','true');dialog.append(picture);
      chestView={picture,type:display.type,locks:slot?.locks??0,opened:!!recentPrize,at:uiNow()};
    }
    const busy=chestFx&&uiNow()<chestFx.until;
    if(recentPrize&&!busy){
      const deck=el('div','prizes');
      for(const [name,values] of Object.entries(recentPrize)) for(const value of values){
        const p=el('div','prize');p.style.setProperty('--order',deck.children.length);
        const card=name==='cards'&&profile.cards.find(k=>k.col===value.col&&k.num===value.num);
        const icon={gems:'gem',coins:'coin',keys:'key_icon',hints:'hint',rockets:'rocket'}[name];
        p.append(card?mini(card.next??card.frame,72,card.col):art.buttonIcon(icon??'collection_badge'),el('span','',card?'New card':`+${value} ${name}`));deck.append(p);
      }
      dialog.append(deck);
    } else paragraph(slot?`${slot.locks} locks · ${profile.wallet.keys} keys`:busy?'Opening…':'No chest waiting.');
    dialog.append(walletRow());
    const playChest=(type,kind)=>{
      const at=uiNow();chestFx={type,kind,at,until:at+(chestRigs[type]?.durations[kind]||.25)};modal('chest');
    };
    const unlock=()=>{
      if(slot.locks&&profile.wallet.keys<=0){modal('keys');return;}
      const r=call('chest');persist();
      if(r?.prize){recentPrize=r.prize;playChest(slot.type,'chest_open');}
      else if(r?.locks<slot.locks){play('chest_lock');playChest(slot.type,`lock_open_${slot.locks}`);}
      else modal('chest');
    };
    list(...(slot?[action('chest-action',slot.locks?tr('txt_tap','Use a key'):tr('txt_open_chest','Open'),'key_icon',unlock,'primary',busy)]:[]),
      action('purchase-chest',`Buy chest · ${profile.chestPrice} coins`,'chest_badge',()=>{
        recentPrize=call('buy_coin_chest');persist();if(recentPrize)playChest(6,'chest_open');
      },'',busy||profile.wallet.coins<profile.chestPrice),action('close-chest',tr('txt_btn_back','Back'),'back',()=>{recentPrize=chestFx=null;showMap();},'',busy));
    if(!busy&&!stepDone(4)&&slot)cue($('chest-action'),settings.chest);
    else if(!busy&&!stepDone(5)&&!slot)cue($('purchase-chest'));
  } else if(name==='keys') {
    label('Trail keys','key_icon');dialog.append(walletRow());
    list(...[1,2].map(i=>{
      const free=i===2&&!stepDone(6),price=settings.keyPrices[i-1];
      return action('get-keys-'+i,`${settings.keys[i-1]} keys · ${free?'Free':price+' gems'}`,'key_icon',()=>{
        if(call('buy_keys',i)){persist();modal('chest');}
      },free?'primary':'',!free&&profile.wallet.gems<price);
    }),action('cancel-keys',tr('txt_btn_back','Back'),'back',()=>modal('chest')));
    if(!stepDone(6))cue($('get-keys-2'));
  } else if(name==='gift') {
    const name=gift;label(name==='rocket'?'Rocket':name==='shuffle'?'Shuffle':'Hint',name);
    const [text,n]=name==='rocket'?['txt_gift_rockets',settings.startRockets]:name==='shuffle'?['txt_gift_shuffles',settings.freeShuffles]:['txt_gift_hints',settings.startHints];
    dialog.append(el('strong','gift-count',`+${n-1}`));paragraph(tr(text,'Use this booster in play.'));
    addPanelFx('gift',.22);
    list(action('ack-booster','Got it','check',()=>{call('booster_lesson',name);persist();gift=null;closeModal();},'primary'));
  } else if(name==='blocked') {
    label(tr('txt_no_moves','No moves available'),'shuffle');paragraph('Shuffle with the original local cost. Rewarded video is unavailable in this preview.');
    list(action('shuffle-board',tr('txt_btn_shuffle','Shuffle'),'shuffle',()=>{
      const before=state.board;
      if(call('shuffle')){
        if(!stepDone(9))gift='shuffle';
        persist();closeModal();play('game_shuffle');refresh();
        fieldFx={kind:'shuffle-out',start:time,end:time+.2,before};
        motion.field='shuffle-out';motion.shuffled=(motion.shuffled??0)+1;
      } else announce('Not enough gems to shuffle.');
    },'primary'),restart(),quit());
    if(!stepDone(9))cue($('shuffle-board'));
  } else if(name==='timeout'||name==='bomb') {
    label(name==='timeout'?tr('txt_no_time','Out of time'):tr('txt_fail','Level failed'),name==='timeout'?'clock':'alert');
    paragraph(name==='timeout'?'Rewarded extra time is unavailable in this preview.':'A bomb ran out of turns.');list(restart(),quit());
  } else if(name==='buy-hints'||name==='buy-rockets') {
    label(name==='buy-hints'?tr('txt_hints_title','Buy hints'):tr('txt_rockets_title','Buy rockets'),name==='buy-hints'?'hint':'rocket');
    paragraph(`${profile.wallet.gems} gems. Rewarded video is unavailable in this preview.`);
    list(action('buy-booster','Spend local gems','gem',()=>{
      const ok=call('buy',name==='buy-hints'?'hints':'rockets');persist();refresh();if(ok)closeModal();else announce('Not enough local gems.');
    },'primary'),back());
  }
  dialog.querySelector('.primary, .ui')?.focus({preventScroll:true});
}
function outcome() {
  if(state.status==='stage') {
    fieldFx={kind:'round',start:time,end:time+.65};play('round_win');renderDirty=true;return;
  }
  if(state.status==='bomb') {
    if(bombScene)return;
    const tiles=state.bombs.map(id=>state.board.find(c=>c.tile?.id===id)?.tile).filter(Boolean);
    bombScene={start:time,tiles,played:0,end:time+Math.max(0,tiles.length-1)*.25+1};
    motion.blasts=0;renderDirty=true;return;
  }
  if(state.status==='blocked') {
    fieldFx={kind:'blocked',start:time,end:time+1.6};renderDirty=true;return;
  }
  if(state.status==='won'||state.status==='timeout') {
    play(state.status==='won'?'game_win':'game_defeat');modal(state.status);return;
  }
  if(!gift&&pendingHintGift){pendingHintGift=false;gift='hint';}
  if(gift)modal('gift');
}
function canPlay() {return scene==='game'&&released&&!paused&&!flight&&outcomeAt===null&&!bombScene&&!fieldFx&&state.status==='playing';}
function stepDone(id){const steps=profile.tutorialSteps;return !!steps?.[Array.isArray(steps)?id-1:id];}
function hintClicked() {
  if(!canPlay())return;
  if(state.mode!==0&&profile.wallet.hints<=0){modal('buy-hints');return;}
  hinted=call('hint',state.mode===0);hintSince=idleSince=time;
  if(hinted&&!stepDone(7))pendingHintGift=true;
  clearCue();persist();refresh();play('booster_hint');
}
function rocketClicked() {
  if(!canPlay())return;
  if(profile.wallet.rockets<=0){modal('buy-rockets');return;}
  const result=call('rocket');if(result)rocketCuePending=false;clearCue();idleSince=time;
  if(result){if(!stepDone(8))gift='rocket';persist();animateMove(result);}else {refresh();outcome();}
}
function select(id) {
  if(!canPlay())return;
  const tile=state.board.find(c=>c.tile?.id===id)?.tile;
  if(!tile)return;
  const {x,y}=tile;
  const result=call('click',x,y);
  if(!result)return;
  artStats.input++;targets.dataset.input=++clickCount;
  if(result.tiles){idleSince=time;clearCue();animateMove(result);return;}
  touchFx={id:result.id,above:state.board.find(c=>c.x===x&&c.y===y-1)?.tile?.id,start:time};
  if(result.wrong||result.kind==='reject') shake={ids:[result.id,result.other],start:time};
  play(result.wrong?'game_plate_change':'game_plate_select');
  if(result.kind==='select') announce(result.wrong?'No connecting path':'Tile selected');
  if(result.kind==='deselect') announce('Selection cleared');
  refresh();
}
function animateMove(result) {
  hinted=null;
  const frame=cfg.FRAME_SHOW_TIME, duration=frame+Math.max(cfg.FRAME_HIDE_TIME,cfg.TILE_HIDE_TIME);
  // 快速连消时，传送带可能还在移动。连线端点和粒子取点击当帧看到的位置。
  const particles=[],origins=new Map();
  if(result.kind!=='rocket'){
    const style=result.kind==='reveal'?4:Math.max(0,Math.min(2,result.speed-1));
    for(const t of [...result.tiles,...result.ice]){
      const [x,y]=tilePose(t);
      origins.set(t.y*12+t.x,[x,y]);
      particles.push(...effects.burst(result.ice.includes(t)?3:style,x,y));
    }
  }
  const shots=result.kind==='rocket'?result.tiles.map((t,i)=>{
    const [x,y]=center(t.x,t.y),a=(i%3)*720,b=i<3?1620:-540;
    const impact=Math.hypot(x-a,y-b)/700;
    const wake=Array.from({length:Math.ceil(impact*12)},(_,j)=>{
      const at=j/12,f=(1-Math.cos(Math.PI*at/impact))/2;
      return effects.effect('trail',a+(x-a)*f,b+(y-b)*f).slice(0,8).map(p=>({...p,start:p.start+at}));
    }).flat();
    return {x,y,a,b,impact,wake,particles:effects.effect('rocket',x,y)};
  }):null;
  const move={...result,start:time,duration:shots?Math.max(...shots.map(p=>p.impact))+.4:duration,
    particles,origins,shots,before:state.board};
  motion.rocket=shots?'flying':null;
  motion.ice=result.ice.length;motion.move=result.kind;
  if(result.path?.length) artStats.lines++;
  play(result.kind==='rocket'?'booster_rocket':result.kind==='reveal'?'game_wood':'game_plate_match');
  if(result.ice.length)play('game_m_ice_crash');
  targets.dataset.lastEffect=result.kind; if(result.path)targets.dataset.segments=result.path.length;
  // 火箭需要等弹道命中。普通配对和揭盖在本次点击内提交，下一次点击直接使用新棋盘。
  if(shots){flight=move;refresh();}
  else finishMove(move);
}
function finishMove(move) {
  call('finish');
  artStats.completedMoves++;
  const next=call('state');
  const start=move.start+move.duration;
  const tail=move.start+cfg.FRAME_SHOW_TIME+Math.max(0,...move.particles.map(p=>p.start+p.life));
  if(!move.shots){
    if(move.kind==='match'&&next.award?.pos)move.points=next.award;
    move.end=Math.max(start,tail,move.points?move.start+1:0);
    clears.push(move);
  }
  // 连续消除时，从上一帧实际显示位置衔接下一段移动，避免点到已经换位的邻牌。
  const prior=new Map(move.before.filter(c=>c.tile).map(c=>[c.tile.id,c.tile]));
  const moving=new Map();
  let motionEnd=start;
  for(const c of next.board) if(c.tile){
    const t=c.tile,p=prior.get(t.id);
    if(!p)continue;
    const [a,b]=tilePose(p),[x,y]=center(t.x,t.y);
    if(a===x&&b===y)continue;
    const wrap=Math.hypot((x-a)/105,(y-b)/112)>2;
    const duration=wrap?.31:Math.hypot(x-a,y-b)/(100*cfg.WIND_SPEED)+.2-t.x*.01;
    moving.set(t.id,{a,b,wrap,duration});
    motionEnd=Math.max(motionEnd,start+duration);
  }
  if(next.bombs.length)play('game_m_bomb_counter');
  motion.drift=moving.size;motion.wrap=[...moving.values()].filter(p=>p.wrap).length;motion.rocket=null;
  if(moving.size)play(motion.wrap?'game_m_convey':'game_m_wind');
  drift=moving.size?{moving,start,end:motionEnd}:null;
  // 仅结算、道具教学和火箭保留原有过渡，正常操作不等待位移或粒子消失。
  if(next.status!=='playing'||gift||pendingHintGift||move.shots)outcomeAt=Math.max(motionEnd,tail);
  refresh(next);
  announce(move.kind==='reveal'?'Covers opened':move.kind==='rocket'?'Rocket cleared tiles':'Pair cleared');
}
function tilePose(t) {
  const [x,y]=center(t.x,t.y);
  const p=drift?.moving.get(t.id);
  if(!p)return [x,y,1];
  const age=time-drift.start;
  if(p.wrap)return age<.1?[p.a,p.b,1-clamp(age/.1)]:[x,y,clamp((age-.2)/.11)];
  const delay=.2-t.x*.01, f=clamp((age-delay)/(p.duration-delay))**3;
  return [p.a+(x-p.a)*f,p.b+(y-p.b)*f,1];
}
function tile(t,x,y,scale=1,opacity=1,visibleFuses) {
  ctx.save();ctx.globalAlpha=opacity;
  const draw=(name,w,h=w,dx=0,dy=0)=>art.frame(ctx,name,x+dx*scale,y+dy*scale,w*scale,h*scale,0,undefined,t.col);
  draw('play_tile',104,109);
  if(t.effect!==43)draw(t.frame,93,96,0,-1);
  if(t.effect===42)draw('play_ice',103);
  if(t.effect===43)draw('play_unknown',98);
  if(t.bomb!=null){
    draw('play_bomb',57,57,23,23);
    if(visibleFuses){
      let fuse=liveFuses.get(t.id);
      if(!fuse){fuse={start:time,cycles:effects.fuseCycles()};liveFuses.set(t.id,fuse);}
      // 引线跟随炸弹移动，位置对准新贴图的火花。
      const count=effects.drawFuse(ctx,fuse.cycles,reduced.matches?.21:time-fuse.start,
        x+(art.theme?38:41)*scale,y+(art.theme?2:-4)*scale,scale);
      visibleFuses.set(t.id,count);
    }
    const counter=String(t.bomb).padStart(2,'0');
    ctx.font=`900 ${28*scale}px system-ui`;ctx.textAlign='center';ctx.lineWidth=5*scale;
    ctx.strokeStyle='#351b12';ctx.fillStyle=t.bomb<=2?'#fff091':'#ffe3b3';
    ctx.strokeText(counter,x+23*scale,y+35*scale);ctx.fillText(counter,x+23*scale,y+35*scale);
  }
  ctx.restore();
}
function drawBoard() {
  // 草原铺在整页底层，透明画布只投影棋盘、牌面和动画。
  ctx.setTransform(1,0,0,1,0,0);
  ctx.clearRect(0,0,canvas.width,canvas.height);
  ctx.setTransform(ratio,0,0,ratio,insetX*ratio,insetY*ratio);
  ctx.save();
  const blastTime=bombScene?time-bombScene.start:0;
  if(bombScene&&!reduced.matches){
    const tick=blastTime-Math.max(0,bombScene.played-1)*.25;
    const decay=1-clamp(tick/(20/60));
    ctx.translate(23*decay*Math.sin(tick*93),19*decay*Math.sin(tick*157+.8));
  }
  if(compact)art.board(ctx,225.5,193,1124,742);
  else art.board(ctx,121.5,81,1332,966);
  const dirs=art.map.tileFrameContract.directionMarker.cssClockwiseDegreesByTerrainCode;
  for(const c of state.board) {
    // 教学上半区留给演示，外圈仍由原寻路逻辑处理。
    if((compact&&outer(c))||(state.mode===0&&(c.y<5||c.cell===0)))continue;
    const [x,y]=center(c.x,c.y);
    if(c.cell===0)art.frame(ctx,'play_block',x,y,103,108);
    else art.frame(ctx,'play_board_cell',x,y,100,104);
    if(c.cell>=3)art.frame(ctx,c.cell<7?'play_icon_wind':'play_icon_convey',x,y,73,73,dirs[c.cell]*Math.PI/180);
  }
  const rocketAge=flight?.shots?time-flight.start:0;
  if(flight?.shots){
    if(!reduced.matches){
      const last=Math.max(...flight.shots.filter(s=>s.impact<=rocketAge).map(s=>s.impact));
      const age=rocketAge-last, strength=1-clamp(age/(6/60));
      if(strength>0)ctx.translate(12*strength*Math.sin(age*174),10*strength*Math.cos(age*159));
    }
    // 火箭暗场只覆盖已经绘制的棋盘。用木板中央的暗纹做遮罩，圆角外的草原保持不变。
    const wood=art.pictures.get('bkg/play_board')??art.fallback('bkg','play_board').img;
    if(wood){
      ctx.save();
      ctx.globalCompositeOperation='source-atop';
      ctx.globalAlpha=.68*clamp(rocketAge/.4)*clamp((flight.duration-rocketAge)/.4);
      ctx.drawImage(wood,wood.width/4,wood.height/4,wood.width/2,wood.height/2,-insetX,-insetY,viewWidth,viewHeight);
      ctx.restore();
    }
  }
  const fieldAge=time-(fieldFx?.start??time);
  const paintedFuses=new Map();
  const visibleFuses=released&&!paused&&fieldFx?.kind!=='round'&&fieldFx?.kind!=='shuffle-out'?paintedFuses:undefined;
  for(const c of (fieldFx?.kind==='shuffle-out'?fieldFx.before:state.board)) if(c.tile) {
    const t=c.tile;
    if(flight?.tiles.some(a=>a.id===t.id) || flight?.ice.some(a=>a.id===t.id))continue;
    const bi=bombScene?.tiles.findIndex(a=>a.id===t.id)??-1;
    if(bi>=0&&blastTime>=bi*.25)continue;
    let [x,y,scale]=tilePose(t);
    const moving=drift?.moving.get(t.id);
    if(moving)placeTarget(moving.node,x,y,scale);
    if(fieldFx?.kind==='enter')scale*=1-(1-clamp((fieldAge-(t.id%13)*.009)/.29))**2;
    if(fieldFx?.kind==='round')scale*=1-clamp((fieldAge-(t.id%7)*.02)/.38);
    if(fieldFx?.kind==='shuffle-out')scale*=1-clamp(fieldAge/.2);
    if(fieldFx?.kind==='shuffle-in')scale*=clamp((fieldAge-(t.id%13)*.012)/.24);
    if(fieldFx?.kind==='blocked'&&fieldAge>1&&!reduced.matches)x+=Math.sin(fieldAge*85+t.id*.4)*24*clamp((1.6-fieldAge)/.6);
    if(!reduced.matches&&shake?.ids.includes(t.id))x+=Math.sin((time-shake.start)*80)*12*Math.max(0,1-(time-shake.start)/.23);
    if(touchFx&&time-touchFx.start<.24){
      const f=Math.sin(Math.PI*(time-touchFx.start)/.24);
      if(touchFx.id===t.id)scale*=1-.08*f;
      if(touchFx.above===t.id)y-=5*f;
    }
    if(scale<=.03)continue;
    tile(t,x,y,scale,1,visibleFuses);
    if(state.selected===t.id)art.frame(ctx,'play_tile_active',x,y,133*scale,137*scale);
    if((hinted??state.hint)?.includes(t.id)&&!paused){drawHintEdge(ctx,x,y,reduced.matches?.2:Math.max(0,time-hintSince),art);}
  }
  for(const id of liveFuses.keys())if(!paintedFuses.has(id))liveFuses.delete(id);
  motion.fuses=[...paintedFuses].filter(([,count])=>count>0).map(([id])=>id);
  if(bombScene)bombScene.tiles.forEach((t,i)=>{
    const age=blastTime-i*.25;if(age<0)return;
    const [x,y]=center(t.x,t.y);
    if(age<.38){ctx.save();ctx.globalAlpha=1-clamp((age-.14)/.24);art.frame(ctx,'play_bomb_effect',x,y,174-age*50);ctx.restore();}
    if(t.particles)effects.draw(ctx,t.particles,age);
  });
  for(const move of clears)drawMove(move);
  if(flight)drawMove(flight);
  if(art.theme) {
    const leafX=compact?261:159,leafY=compact?918:1010;
    art.frame(ctx,'reeds',leafX,leafY,108,104,-.34);
    art.frame(ctx,'reeds',1575-leafX,leafY,106,102,.47);
  }
  ctx.restore();
  if(released&&state.lesson)drawLesson(ctx,state.lesson,time-lessonSince,tr,tile,reduced.matches,art);
  if(!paused&&state.target&&!flight) {
    const t=state.board.find(c=>c.tile?.id===state.target)?.tile;
    if(t)guide?.draw(ctx,...center(t.x,t.y),reduced.matches?.2:time-handSince);
  }
  for(const move of clears)if(move.points){
    const pointsFx=move.points,age=time-move.start;
    if(age>=cfg.TILE_HIDE_TIME&&age<1){
      const f=clamp((age-cfg.TILE_HIDE_TIME)/.8),x=pointsFx.pos.x+(720-pointsFx.pos.x)*f**2,y=(1080-pointsFx.pos.y)*(1-f**2)-36;
      ctx.save();ctx.globalAlpha=1-f**5;
      ctx.textAlign='center';ctx.font=`900 ${46+10*Math.sin(f*Math.PI)}px system-ui`;
      ctx.strokeStyle='#332415';ctx.lineWidth=8;ctx.fillStyle=pointsFx.mult>1?'#fff581':'#fff2c7';
      const text=pointsFx.time?`+${pointsFx.time}s`:`+${pointsFx.score}`;
      ctx.strokeText(text,x,y);ctx.fillText(text,x,y);ctx.restore();
    }
  }
}
// 独立绘制各回合的快照，新点击不会清掉上一条连线或重复结算。
function drawMove(move) {
  const s=time-move.start,d=Math.max(0,(s-cfg.FRAME_SHOW_TIME)/(move.duration-cfg.FRAME_SHOW_TIME));
  if(s>=move.duration)return effects.draw(ctx,move.particles,s-cfg.FRAME_SHOW_TIME);
  const origin=(x,y)=>move.origins.get(y*12+x)??center(x,y);
  for(const hit of move.ice) {
    const [x,y]=origin(hit.x,hit.y);
    // 普通回合的新牌已由棋盘绘制，只让表层冰块淡出。
    if(move.shots){
      const old=move.before.find(c=>c.tile?.id===hit.id)?.tile;
      if(old)tile({...old,effect:41},x,y);
    }
    ctx.globalAlpha=1-d;art.frame(ctx,'play_ice',x,y,103);ctx.globalAlpha=1;
  }
  for(const [index,t] of move.tiles.entries()) {
    const [x,y]=origin(t.x,t.y), shot=move.shots?.[index];
    const vanish=shot?clamp((s-shot.impact)/cfg.TILE_HIDE_TIME):d;
    if(move.kind==='reveal'||(shot&&t.effect===43)) {
      if(shot)tile({...t,effect:41},x,y);
      ctx.globalAlpha=1-vanish;art.frame(ctx,'play_unknown',x,y,98*(1+vanish*.14));ctx.globalAlpha=1;
    }else if(vanish<1)tile(t,x,y,1+Math.sin(vanish*Math.PI)*.11-vanish*.52,1-vanish);
    if(!shot){ctx.globalAlpha=1-vanish;art.frame(ctx,'play_tile_active',x,y,133,137);ctx.globalAlpha=1;}
    else if(s<shot.impact){
      const f=(1-Math.cos(Math.PI*s/shot.impact))/2, px=shot.a+(x-shot.a)*f,py=shot.b+(y-shot.b)*f;
      const angle=Math.atan2(y-shot.b,x-shot.a);
      effects.draw(ctx,shot.wake,s);
      art.frame(ctx,'play_tile_line',px-Math.cos(angle)*60,py-Math.sin(angle)*60,110,102,angle);
      art.frame(ctx,'rocket',px,py,78,78,angle+Math.PI/4,['gui','booster_2']);
    }else effects.draw(ctx,shot.particles,s-shot.impact);
  }
  if(move.path?.length) {
    ctx.globalAlpha=Math.max(.15,1-d);
    move.path.forEach(([x1,y1,x2,y2],i)=>{
      const [a,b]=origin(x1,y1),[x,y]=origin(x2,y2),length=Math.hypot(x-a,y-b);
      if(i)art.frame(ctx,'play_tile_turn',a,b,28);
      art.frame(ctx,'play_tile_line',(x+a)/2,(y+b)/2,length+8,60,Math.atan2(y-b,x-a));
    });
    ctx.globalAlpha=1;
  }
  effects.draw(ctx,move.particles,s-cfg.FRAME_SHOW_TIME);
}
function updateChest() {
  if(paused!=='chest'||!chestView){motion.chest=null;return;}
  const now=uiNow();
  if(chestFx&&chestFx.until<=now){
    const type=chestFx.type;chestFx=null;modal('chest');
    if(recentPrize&&!chestView){
      const picture=el('canvas','chest-rig');picture.width=420;picture.height=215;picture.setAttribute('aria-hidden','true');
      dialog.querySelector('.prizes')?.before(picture);chestView={picture,type,opened:true,at:now};
    }
  }
  if(!chestView)return;
  const {picture,type,locks,opened,at}=chestView,rig=chestRigs[type];
  const kind=chestFx?.kind??(opened?'chest_opened':`idle_chest_${locks}`);
  motion.chest=kind;
  const c=picture.getContext('2d');c.clearRect(0,0,420,215);
  const elapsed=now-(chestFx?.at??at);
  const beam=art.pictures.get('collections/blur');
  if(beam){c.save();c.globalAlpha=.5;c.drawImage(beam,78,-22,264,264);c.restore();}
  const fall=!chestFx&&!opened?(1-clamp(elapsed/.35))**2*42:0;
  rig?.draw(c,210,161-fall,reduced.matches?(chestFx?rig.durations[kind]??0:0):elapsed,kind,{scale:.58,loop:!chestFx});
}
function loop(timestamp) {
  requestAnimationFrame(loop);
  const dt=previousTime?Math.min(.12,(timestamp-previousTime)/1000):0;previousTime=timestamp;
  if(!document.hidden){updateCue();updateChest();updatePanelFx();updateWallet();}
  if(scene!=='game')return;
  if(!paused&&released&&!document.hidden) {
    time+=dt;
    if(flight&&time-flight.start>=flight.duration){
      const rocket=flight;flight=null;finishMove(rocket);
    }
    if(drift&&time>=drift.end){
      for(const {node} of drift.moving.values())placeTarget(node,...center(+node.dataset.x,+node.dataset.y));
      drift=null;motion.drift=motion.wrap=0;renderDirty=true;
    }
    for(let i=clears.length-1;i>=0;i--)if(time>=clears[i].end){clears.splice(i,1);renderDirty=true;}
    if(outcomeAt!==null&&time>=outcomeAt){outcomeAt=null;refresh();outcome();}
    if(shake && time-shake.start>=.24){shake=null;renderDirty=true;}
    if(touchFx&&time-touchFx.start>=.24){touchFx=null;renderDirty=true;}
    if(fieldFx&&time>=fieldFx.end){
      const kind=fieldFx.kind;fieldFx=null;renderDirty=true;
      if(kind==='blocked')modal('blocked');
      else if(kind==='round'){
        const at=time;call('next_stage');refresh();fieldFx={kind:'enter',start:at,end:at+cfg.SCR_TRANSITION_TIME};
      } else if(kind==='shuffle-out'){
        fieldFx={kind:'shuffle-in',start:time,end:time+.4};
      } else outcome();
    }
    if(bombScene&&time<bombScene.end){
      const due=Math.min(bombScene.tiles.length,Math.floor((time-bombScene.start)/.25)+1);
      for(;bombScene.played<due;bombScene.played++){
        const t=bombScene.tiles[bombScene.played];t.particles=effects.effect('bomb',...center(t.x,t.y));
        const neighbors=state.board.filter(c=>c.tile&&Math.abs(c.x-t.x)+Math.abs(c.y-t.y)===1).map(c=>c.tile.id);
        shake={ids:neighbors,start:time};
        play('game_m_bomb_explosion');
      }
      motion.blasts=bombScene.played;
    }else if(bombScene&&paused!=='bomb')modal('bomb');
    if(!paused&&(state.mode===2||state.mode===0||state.status==='playing')) {
      call('tick',dt);
      if(state.mode!==1) {
        const next=call('clock');
        if(next.status!==state.status||next.time!==state.time||next.handSerial!==state.handSerial||
          next.lessonSerial!==state.lessonSerial||next.hint?.join()!==state.hint?.join()) {
          trackLesson(next);Object.assign(state,next,{target:next.target,hint:next.hint});renderDirty=true;updateHud();
          if(state.status==='timeout')outcome();
        }
      }
    }
    if(canPlay()&&rocketCuePending&&!uiCue)cue($('rocket-button'));
    if(canPlay()&&state.mode!==0&&!rocketCuePending&&!idleCueShown&&time-idleSince>=(stepDone(7)?settings.attention:settings.hint)){
      idleCueShown=true;
      if(!stepDone(7))cue($('hint-button'));
      else $('hint-button')?.animate([{filter:'brightness(1)'},{filter:'brightness(2.1)'},{filter:'brightness(1)'}],{duration:650,iterations:3});
    }
  }
  motion.field=fieldFx?.kind??null;
  motion.points=clears.some(move=>move.points&&time<move.start+1);motion.bombAnimating=!!bombScene&&!paused;
  const fuseLoop=liveFuses.size&&!reduced.matches&&!document.hidden;
  if(renderDirty||(!paused&&(flight||drift||shake||hinted||state.hint||state.target||fieldFx||bombScene||touchFx||clears.length||motion.lesson||fuseLoop))) {
    drawBoard();renderDirty=false;
  }
}
async function boot() {
  const [sources,manifest,loaded,en,ru]=await Promise.all([
    loadResource('game-data/lua.json'),loadResource('defold/platforms/poki/custom/manifest.json'),loadArt(),
    loadResource('defold/custom/languages/en.json'),loadResource('defold/custom/languages/ru.json')]);
  art=loaded;
  if(!art.pictures.has('gameBackground')) document.body.style.setProperty('--land',`url('${new URL('../'+originalBase+'images/bkg/back_part.png',import.meta.url)}')`);
  [effects,guide]=await Promise.all([loadEffects(art),loadGuide(art),...([2,3,4,6].map(async type=>{
    chestRigs[type]=await loadRig(`defold/sources/game/animations/chest_${type}/chest_${type}.spinejson`,art);
  }))]);
  call=createCore(globalThis.fengari,sources,manifest,saved()).call;
  profile=call('profile');cfg=call('presentation');settings=call('tutorial_config');
  positions=Array.from({length:8},(_,y)=>Array.from({length:12},(_,x)=>call('position',x+1,y+1)));
  dict={en:en.en,ru:ru.ru};locale=profile.options.lang==='ru'?'ru':'en';document.documentElement.lang=locale;
  initHud(); app.setAttribute('aria-busy','false'); initialized=true;
  // 为浏览器回归脚本提供只读的关卡、动效和输入状态。
  Object.defineProperty(window,'trailReadout',{value:()=>({state:scene==='game'?call('state'):null,
    pairs:canPlay()?call('pairs'):[],profile:call('profile'),scene,modal:paused,motion:{...motion},time,...artStats})});
  if(profile.tutorial)showMap();else start(0,1);
  requestAnimationFrame(loop);
}
window.addEventListener('blur',()=>{if(initialized&&scene==='game'&&released&&!paused&&state.status!=='won')modal('pause');});
document.addEventListener('visibilitychange',()=>{if(initialized){if(document.hidden&&scene==='game'&&released&&!paused)modal('pause');updateMusic();}});
document.addEventListener('keydown',e=>{
  if(!initialized)return;
  if(e.key==='Escape') {
    if(paused==='tips'){if(!$('ack-tips')?.disabled)modal('collection');}
    else if(['settings','collection','pause','buy-hints','buy-rockets'].includes(paused))closeModal();
    else if(!paused&&scene==='game')modal('pause');
  }
  if(e.key==='Tab'&&paused) {
    const items=[...dialog.querySelectorAll('button:not(:disabled)')];
    if(items.length&&(e.shiftKey?document.activeElement===items[0]:document.activeElement===items.at(-1))) {
      e.preventDefault();(e.shiftKey?items.at(-1):items[0]).focus();
    }
  }
});
boot().catch(error=>{$('boot').hidden=false;$('boot').textContent='Unable to open the local preview: '+error.message;console.error(error);});
