'use strict';
// Pure offline activity ledger. The host supplies approved thresholds and native match evidence.
(function(root,f){const api=f();if(typeof module==='object'&&module.exports)module.exports=api;else root.CWEventLedger=api;})(globalThis,()=>{
  const dayMs=86400000, maxPlay=1800, maxRuns=4096;
  const okInt=(x,a,b)=>Number.isSafeInteger(x)&&x>=a&&x<=b;
  const safeId=x=>typeof x==='string'&&/^[a-z][a-z0-9_-]{0,63}$/.test(x)&&!['constructor','prototype','__proto__'].includes(x);
  const goodRun=x=>typeof x==='string'&&/^[a-zA-Z0-9_-]{12,96}$/.test(x);
  const modes=new Set(['team-brawl','battle-royale','takedown']);
  const scope=new Set(['daily','starter','event']);
  const metric=new Set(['matches','wins','active-seconds']);
  const initial=()=>({v:1,day:-1,today:{matches:0,wins:0,seconds:0},lifetime:{matches:0,wins:0,seconds:0},events:{},seen:[],claimed:{}});
  function own(o,k){return o&&Object.hasOwn(o,k)?o[k]:undefined}
  function normalizeCounter(v){
    const matches=okInt(v?.matches,0,10000000)?v.matches:0;
    return {matches,wins:okInt(v?.wins,0,matches)?v.wins:0,seconds:okInt(v?.seconds,0,86400000000)?v.seconds:0}
  }
  function safeState(input){
    let s=initial();
    if(input?.v!==1)return s;
    s.day=okInt(input.day,-1,10000000)?input.day:-1;
    s.today=normalizeCounter(input.today);s.lifetime=normalizeCounter(input.lifetime);
    for(const [k,v] of Object.entries(input.events??{}))if(safeId(k))s.events[k]=normalizeCounter(v);
    s.seen=Array.isArray(input.seen)?[...new Set(input.seen.filter(goodRun))].slice(-maxRuns):[];
    for(const [k,v] of Object.entries(input.claimed??{}))if(typeof k==='string'&&/^(daily-\d+|starter|event-[a-z0-9_-]+):[a-z0-9_-]+$/.test(k)&&v===true)s.claimed[k]=true;
    return s;
  }
  function normalTask(t){
    if(!safeId(t?.id)||!scope.has(t.scope)||!metric.has(t.metric)||!okInt(t.target,1,86400000)||!safeId(t.reward))return false;
    if(t.scope!=='event')return true;
    return safeId(t.eventId)&&okInt(t.start,0,8640000000000000)&&okInt(t.end,t.start+1,8640000000000000);
  }
  function rules(conf){
    if(!conf||!okInt(conf.offsetMinutes,-840,840)||!Array.isArray(conf.tasks)||!conf.tasks.every(normalTask))throw Error('Invalid activity configuration');
    const ids=new Set(), dates=new Map();
    for(const t of conf.tasks){
      if(ids.has(t.id))throw Error('Duplicate task ID');ids.add(t.id);
      if(t.scope==='event'){const d=t.start+':'+t.end;if(dates.has(t.eventId)&&d!==dates.get(t.eventId))throw Error('Event date mismatch');dates.set(t.eventId,d);}
    } return conf;
  }
  function dayFor(now,offset){return Math.max(0,Math.floor((now+offset*60000)/dayMs))}
  function roll(s,day){
    if(day>s.day){s.day=day;s.today={matches:0,wins:0,seconds:0};for(const key of Object.keys(s.claimed))if(key.startsWith('daily-')&&!key.startsWith('daily-'+day+':'))delete s.claimed[key];}
    return s;
  }
  function activeEvent(t,now){return t.scope==='event'&&now>=t.start&&now<t.end;}
  function add(c,seconds,win){c.matches++;if(win)c.wins++;c.seconds+=seconds;}
  function record(input,entry,now,conf){
    const cfg=rules(conf),s=safeState(input);
    if(!okInt(now,0,8640000000000000)||!entry||!goodRun(entry.runId)||!modes.has(entry.mode)||entry.end!=='native-result'||
       !['win','loss','draw'].includes(entry.outcome)||!okInt(entry.activeSeconds,1,maxPlay)||entry.participated!==true)
      return {accepted:false,state:s,reason:'ineligible'};
    const d=dayFor(now,cfg.offsetMinutes);
    if(d<s.day)return {accepted:false,state:s,reason:'clock-behind'};
    if(s.seen.includes(entry.runId))return {accepted:false,state:s,reason:'already-recorded'};
    roll(s,d);s.seen.push(entry.runId);if(s.seen.length>maxRuns)s.seen.shift();
    const win=entry.outcome==='win';add(s.today,entry.activeSeconds,win);add(s.lifetime,entry.activeSeconds,win);
    for(const id of new Set(cfg.tasks.filter(t=>activeEvent(t,now)).map(t=>t.eventId))){
      let c=own(s.events,id);if(!c)c=s.events[id]=normalizeCounter();add(c,entry.activeSeconds,win);
    }
    return {accepted:true,state:s}
  }
  function describe(input,now,conf){
    const cfg=rules(conf),s=safeState(input);
    if(!okInt(now,0,8640000000000000))throw Error('Invalid timestamp');
    const d=dayFor(now,cfg.offsetMinutes);
    if(d<s.day)return {state:s,tasks:[],clockBehind:true};
    roll(s,d);
    const tasks=cfg.tasks.filter(t=>t.scope!=='event'||activeEvent(t,now)).map(t=>{
      const c=t.scope==='daily'?s.today:t.scope==='starter'?s.lifetime:own(s.events,t.eventId)||normalizeCounter();
      const cycle=t.scope==='daily'?'daily-'+d:t.scope==='starter'?'starter':'event-'+t.eventId;
      const claimId=cycle+':'+t.id;
      const count=t.metric==='active-seconds'?c.seconds:c[t.metric];
      const state=own(s.claimed,claimId)?'claimed':count>=t.target?'claimable':'locked';
      return {id:t.id,claimId,reward:t.reward,progress:Math.min(count,t.target),target:t.target,state};
    });
    return {state:s,tasks,clockBehind:false};
  }
  function claim(input,taskId,now,conf){
    const v=describe(input,now,conf), t=v.tasks.find(x=>x.id===taskId);
    if(!t||t.state!=='claimable')return {accepted:false,state:v.state};
    v.state.claimed[t.claimId]=true;
    // The runtime must persist state before displaying the reward, then apply by the same idempotency key.
    return {accepted:true,state:v.state,reward:{id:t.reward,claimId:t.claimId}}
  }
  return Object.freeze({initial,record,describe,claim});
});
