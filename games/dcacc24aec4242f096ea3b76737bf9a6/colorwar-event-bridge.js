'use strict';
(function(root,make){const api=make();if(typeof module==='object'&&module.exports)module.exports=api;else root.CWEventBridge=api;})(globalThis,()=>{
 const ms=(n)=>Number.isFinite(n)&&n>=0?n:0;
 function tracker(sessionId){
  let lastRun=0, lastNow=0, lastFrame=-1, lastMotion=-Infinity, active=0, sent=0;
  return function sample(a){
   if(!a||!Number.isInteger(a.run)||!Number.isInteger(a.done))return null;
   const now=ms(a.now), advanced=lastFrame>=0 && a.frame!==lastFrame;
   const dt=Math.max(0,Math.min(220,now-lastNow));
   lastNow=now;lastFrame=a.frame;
   if(a.run!==lastRun){lastRun=a.run;lastMotion=-Infinity;active=0;}
   if(!a.visible)lastMotion=-Infinity;
   if(a.visible&&a.run>0&&a.done!==a.run&&a.mode===1&&advanced){
    if(a.move===1)lastMotion=now;
    if(now-lastMotion<=5000)active+=dt;
   }
   if(!a.result||a.run<=0||a.run!==a.done||a.run===sent||a.resultMode!==1)return null;
   sent=a.run;
   const seconds=Math.min(1800,Math.floor(active/1000));
   if(seconds<1)return null;
   return { runId:sessionId+'-'+a.run, mode:'team-brawl', end:'native-result', participated:true,
     activeSeconds:seconds, outcome:a.win?'win':'loss' };
  }
 }
 return Object.freeze({tracker});
});
