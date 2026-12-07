import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {test} from 'node:test';
import assert from 'node:assert/strict';

function fixtures(shared,features) {
    const scope={window:{},Date,URL,performance};
    for (const file of ['harvest-local-model.js','harvest-local-activities.js']) {
        let text;
        try {text=readFileSync(new URL('../game/'+file,import.meta.url),'utf8');}
        catch(e){if(e.code!=='ENOENT')throw e;}
        if(text)runInNewContext(text,scope,{filename:file});
    }
    const create=scope.window.HarvestLocalActivities?.create;
    assert.equal(typeof create,'function','browser activity coordinator must exist');
    const state=shared||{raw:undefined};
    const take=fn=>fn(state.raw?structuredClone(state.raw):undefined);
    let writes=0, timers=0, delayWrite, delayProbe;
    const store={read:async fn=>take(fn),update:async fn=>{if(delayWrite){const d=delayWrite;delayWrite=null;await d;}
        const written=take(fn);if(written.state!==undefined){writes++;state.raw=structuredClone(written.state);}return written.result;}};
    let online=false, allowed=false, requests=0;
    const gate={state:()=>online?'reachable':'unreachable', invalidate(){online=false;},async check(){requests++;
        if(delayProbe){const d=delayProbe;delayProbe=null;await d;}return online=allowed;}};
    const pauseNext=set=>{let resume;set(new Promise(ok=>{resume=ok;}));return resume;};
    let tokens=0;
    const receipts=new Set();
    const wallet={localRewardReceipt:async id=>receipts.has(id),async creditLocalReward(x,allowedAtCommit){
        if(!allowedAtCommit())return {status:'offline'};
        if(receipts.has(x.id))return {status:'claimed',tokens};
        receipts.add(x.id);tokens+=x.amount;return {status:'granted',tokens};
    }};
    let wall=new Date(2026,11,7,12,0).getTime(), mono=0;
    const clock={wall:()=>wall,mono:()=>mono};
    const step = (ms,offset=ms) => {mono+=ms;wall+=offset;};
    return {api:create({gate,store,wallet,features,activated:()=>{timers++;},...clock}),clock,step,state,
        token:()=>tokens,probes:()=>requests,writes:()=>writes,timers:()=>timers,
        holdWrite:()=>pauseNext(p=>{delayWrite=p;}),holdProbe:()=>pauseNext(p=>{delayProbe=p;}),
        wallAt(ms){wall=ms;},connection(v){allowed=v;if(!v)gate.invalidate();},expired(){gate.invalidate();}};
}

test('only a verified gate allows joining or awarding, but already joined sales work offline',async()=>{
    const f=fixtures(), a=f.api;
    assert.equal(f.probes(),0);
    assert.equal(await a.sale({id:'d0',units:180}),false);
    assert.equal(f.probes(),0);
    assert.equal(await a.join('NG'),false);
    assert.equal((await a.claim('gift')).status,'offline');
    assert.equal(f.token(),0);
    f.connection(true);
    assert.equal(await a.join('NG'),true);
    assert.equal((await a.claim('gift')).status,'granted');
    assert.equal((await a.claim('gift')).status,'claimed');
    f.connection(false);
    assert.equal(await a.sale({id:'d1',units:195}),true);
    assert.equal(await a.sale({id:'d1',units:195}),false);
    assert.equal((await a.snapshot()).state.points,1);
    assert.equal(f.token(),1);
});

test('only consecutive foreground play intervals earn time and large gaps, pauses, clock changes and offline do not',async()=>{
    const f=fixtures(), a=f.api;f.connection(true);await a.activate('supplies');
    a.tick(true); f.step(1000);a.tick(true); f.step(1000);a.tick(false);
    f.step(4000);a.tick(true); f.step(5000);a.tick(true);
    f.step(1000,-60000);a.tick(true); f.step(1000);a.tick(false);
    f.connection(false);f.step(1000);a.tick(true); f.step(1000);a.tick(true);
    f.connection(true);await a.activate('supplies'); a.tick(true); f.step(1000,60000);a.tick(true);
    f.step(1000);a.tick(true);
    const s=await a.snapshot();assert.equal(s.state.activeMs,2000);
    assert.equal((await a.claim('supplies',3)).status,'not-ready');
});

test('overlapping qualifying interval across two sessions is applied once',async()=>{
    const shared={raw:undefined}, a=fixtures(shared), b=fixtures(shared);
    for (const f of [a,b]){f.connection(true);await f.api.activate('supplies');f.api.tick(true);f.step(1000);f.api.tick(true);}
    assert.equal((await a.api.snapshot()).state.activeMs,1000);
    assert.equal((await b.api.snapshot()).state.activeMs,1000);
});

test('a reached 3-minute tier yields one real credit and while offline preserved time never opens claim',async()=>{
    const f=fixtures(), a=f.api; f.connection(true); await a.activate('supplies');
    a.tick(true);
    for(let i=0;i<180;i++){f.step(1000);a.tick(true);}
    const loaded=await a.snapshot();assert.equal(loaded.state.activeMs,180000);assert.equal(loaded.supplies[0].ready,true);
    f.connection(false);a.pause();
    assert.equal((await a.claim('supplies',3)).status,'offline');
    assert.equal((await a.snapshot()).state.activeMs,180000);
    f.connection(true);
    assert.equal((await a.claim('supplies',3)).status,'granted');
    assert.equal((await a.claim('supplies',8)).status,'not-ready');
    assert.deepEqual((await a.snapshot()).supplies.map(x=>x.claimed).join(','),'true,false');
});

test('disabled activities cannot start timers, write sale state or grant a hidden reward',async()=>{
    const f=fixtures(undefined,{week:false,gift:true,supplies:false});f.connection(true);
    assert.equal(await f.api.activate('gift'),true);
    assert.equal(await f.api.activate('supplies'),false);
    await f.api.sale({id:'hidden-week',units:220});
    for(let i=0;i<20;i++){f.step(1000);f.api.tick(true);}
    const s=await f.api.snapshot();
    assert.equal(s.state.activeMs,0);assert.equal(s.state.unlocked,false);
    assert.equal(f.timers(),0);assert.equal(f.writes(),0);
    assert.equal((await f.api.claim('week')).status,'disabled');
    assert.equal(f.probes(),1);
});

test('a visible gift alone does not arm time; supply cap stops writes and probes until the next day',async()=>{
    const f=fixtures(),a=f.api;f.connection(true);await a.activate('gift');
    for(let i=0;i<10;i++){f.step(1000);a.tick(true);}
    assert.equal((await a.snapshot()).state.activeMs,0);assert.equal(f.timers(),0);
    await a.activate('supplies');a.tick(true);
    for(let i=0;i<480;i++){f.step(1000);a.tick(true);}
    assert.equal((await a.snapshot()).state.activeMs,480000);assert.equal(a.needsTime(),false);
    const writes=f.writes(),probes=f.probes();f.expired();
    for(let i=0;i<30;i++){f.step(1000);a.tick(true);}
    await a.snapshot();assert.equal(f.writes(),writes);assert.equal(f.probes(),probes);
    f.step(86400000);assert.equal(a.needsTime(),true);
});

test('retries failed reachability at a bounded interval only during real foreground play',async()=>{
    const f=fixtures(),a=f.api;assert.equal(await a.activate('supplies'),false);
    f.step(60000);a.tick(false);assert.equal(f.probes(),1);
    a.tick(true,false);assert.equal(f.probes(),1);
    a.tick(true,true);await Promise.resolve();assert.equal(f.probes(),2);
    f.connection(true);f.step(14999);a.tick(true,true);assert.equal(f.probes(),2);
    f.step(1);a.tick(true,true);await Promise.resolve();assert.equal(f.probes(),3);
    f.step(1000);a.tick(true,true);f.step(1000);a.tick(true,true);
    assert.equal((await a.snapshot()).state.activeMs,1000);
});

test('a cached successful probe never earns time after the device reports offline',async()=>{
    const f=fixtures(),a=f.api;f.connection(true);await a.activate('supplies');
    a.tick(true,true);f.step(1000);a.tick(true,false);f.step(1000);a.tick(true,false);
    assert.equal((await a.snapshot()).state.activeMs,0);assert.equal(f.probes(),1);
});

test('a real sale keeps the previous week when the wallet/store turn completes just after Monday',async()=>{
    const f=fixtures(),a=f.api;f.connection(true);
    f.wallAt(new Date(2026,11,13,23,59,59,900).getTime());
    await a.sale({id:'unlock',units:10});assert.equal(await a.join('NG'),true);
    assert.equal(await a.sale({id:'already-counted',units:19}),true);
    const release=f.holdWrite();const waiting=a.sale({id:'edge',units:25});
    f.step(200);release();assert.equal(await waiting,true);
    const snapshot=await a.snapshot();assert.equal(snapshot.state.history[0].points,2);assert.equal(snapshot.state.points,0);
});

test('a native pre-midnight sale remains in its closing week even if another tab rolls the shared record first',async()=>{
    const shared={raw:undefined}, a=fixtures(shared), b=fixtures(shared);
    const pre=new Date(2026,11,13,23,59,59,900).getTime();
    a.wallAt(pre); b.wallAt(pre+200); a.connection(true);
    await a.api.sale({id:'edge-unlock',units:33});assert.equal(await a.api.join('NG'),true);
    assert.equal(await a.api.sale({id:'prior-point',units:33}),true);
    const release=a.holdWrite();const waiting=a.api.sale({id:'late-native',units:56});
    a.step(200);await b.api.sale({id:'new-week-no-join',units:30});
    release();assert.equal(await waiting,true);
    const s=await b.api.snapshot();assert.equal(s.state.history[0].points,2);assert.equal(s.state.points,0);
});

test('week rewards open after the close window and an expired old receipt cannot change the frozen rank',async()=>{
    const f=fixtures(),a=f.api;f.connection(true);
    f.wallAt(new Date(2026,11,7,23,59,59,900).getTime());
    await a.sale({id:'first-native',units:12});assert.equal(await a.join('NG'),true);
    for(let day=0;day<7;day++) {
        f.wallAt(new Date(2026,11,7+day,23,59,59,900).getTime());
        for(let n=0;n<20;n++) assert.equal(await a.sale({id:`score-${day}-${n}`,units:25}),true);
    }
    const late=f.clock.wall();f.step(200);
    let s=await a.snapshot();assert.equal(s.week.settling,true);assert.equal(s.week.ready,false);
    assert.equal((await a.claim('week')).status,'not-ready');assert.equal(f.token(),0);
    f.step(15000);
    assert.equal(await a.sale({id:'expired-past-sale',units:14,at:late}),false);
    s=await a.snapshot();assert.equal(s.state.history[0].points,140);
    assert.equal(s.week.ready,true);assert.equal(s.week.amount,3);
    assert.equal((await a.claim('week',undefined,s.week.id)).status,'granted');assert.equal(f.token(),3);
});

test('an old sale transaction delayed beyond the close window cannot mutate still-unrolled storage',async()=>{
    const f=fixtures(),a=f.api;f.connection(true);
    f.wallAt(new Date(2026,11,13,23,59,59,900).getTime());
    await a.sale({id:'final-unlock',units:14});assert.equal(await a.join('NG'),true);
    assert.equal(await a.sale({id:'on-time',units:14}),true);
    const release=f.holdWrite(); const waiting=a.sale({id:'pending-past-deadline',units:26});
    f.step(16000);const display=await a.snapshot();assert.equal(display.week.settling,false);
    assert.equal(display.state.history[0].points,1);
    release();assert.equal(await waiting,false);
    assert.equal((await a.snapshot()).state.history[0].points,1);
});

test('a stale board join cannot change the next week choice',async()=>{
    const f=fixtures();f.connection(true);f.wallAt(new Date(2026,11,13,23,59,59,900).getTime());
    await f.api.sale({id:'join-unlock',units:12});const shown=(await f.api.snapshot()).state.week;
    f.step(200);assert.equal(await f.api.join('NG',shown),false);
    const s=await f.api.snapshot();assert.equal(s.state.region,null);
    assert.equal(await f.api.join('PK',s.state.week),true);
});

test('a click bound to a displayed receipt cannot award a new day after a slow connection check',async()=>{
    const f=fixtures(),a=f.api;f.connection(true);
    f.wallAt(new Date(2026,11,13,23,59,59,900).getTime());
    const shown=(await a.snapshot()).gift.id;
    const release=f.holdProbe();const waiting=a.claim('gift',undefined,shown);
    f.step(200);release();
    assert.equal((await waiting).status,'stale');assert.equal(f.token(),0);
    const now=(await a.snapshot()).gift.id;assert.notEqual(now,shown);
    assert.equal((await a.claim('gift',undefined,shown)).status,'stale');
    assert.equal((await a.claim('gift',undefined,now)).status,'granted');
    assert.equal(f.token(),1);
});
