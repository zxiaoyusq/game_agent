/* Official color dye hard iframe adapter. SDK parent/index.html is unchanged. */
'use strict';
(() => {
 let nextAt=0,rewardAt=0;
 const active=Object.create(null);
 let tip=0;
 function showAdTips(){const e=document.getElementById('adTips');if(!e)return;e.style.display='block';clearTimeout(tip);tip=setTimeout(()=>e.style.display='none',1500);}
 function send(kind,callback){
  if(typeof callback!=='function')callback=()=>{};
  const reject=()=>{if(kind==='reward')showAdTips();callback(false);};
  const slot=kind==='reward'?'MIAD':'MIAD_NEXT',now=Date.now();
  let parentSDK;
  try{if(window.parent===window||!navigator.onLine||window.parent.location.origin!==location.origin)return reject();parentSDK=window.parent.h5sdk;}catch{return reject();}
  if(typeof parentSDK?.adBreak!=='function'||active[slot]||now<(kind==='reward'?rewardAt:nextAt))return reject();
  if(kind==='reward')rewardAt=now+5000;else nextAt=now+30000;
  let settled=false,token={},timer;
  function complete(ok,reply){
   if(reply&&active[slot]===token){active[slot]=null;clearTimeout(timer);}
   if(settled)return;settled=true;
   if(!ok&&kind==='reward')showAdTips();
   callback(ok===true);
  }
  token._callback=()=>complete(true,true);
  token._failback=()=>complete(false,true);
  active[slot]=token;window.parent[slot]=token;
  timer=setTimeout(()=>complete(false,false),90000);
  try{window.parent.postMessage(kind,location.origin);}catch{complete(false,true);}
 }
 window.adSetVideo=cb=>send('reward',cb);
 window.adSetInter=cb=>send('next',cb);
 window.showAdTips=showAdTips;
})();
