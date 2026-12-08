const assert=require('node:assert/strict'),path=require('node:path');
const {create,configFor}=require(path.resolve(process.argv[2]||'analysis/v232_online_candidate/game','online-challenge-model.js'));
const day=21000,config=configFor(day),map=new Map(),wallet=new Set();let now=day*86400000+1000,submits=0;
const provider={status:async()=>({connected:true,day,challengeId:'daily-'+day,seed:12345,seconds:150,endsAtMs:(day+1)*86400000}),start:async id=>({challengeId:id,attemptId:'attempt-1'}),submit:async s=>{submits++;return {accepted:true,completed:s.outcome==='win'}},claim:async id=>({verified:true,kind:'online_challenge',day,id:id+'-grant'})};
const generate=()=>({board:config.mask.map(row=>row.map(v=>v?1:0))});
const make=()=>create({native:true,provider,storage:{getItem:k=>map.get(k)||null,setItem:(k,v)=>map.set(k,v)},generate,now:()=>now,credit:r=>{if(wallet.has(r.id))return false;wallet.add(r.id);return true},credited:r=>wallet.has(r.id)});
(async()=>{
 let m=make();await m.check();assert(await m.start());let s=m.state();assert.equal(s.native,true);assert.equal(s.sourceLevel,config.sourceLevel);assert.equal(s.seed,12345);assert.equal(s.seconds,150);
 const board=generate().board,occupied=board.flat().filter(Boolean).length;
 let removed=0;for(let y=0;y<board.length&&removed<2;y++)for(let x=0;x<board[y].length&&removed<2;x++)if(board[y][x]){board[y][x]=0;removed++}
 const checkpoint={board,timer:125,score:200,theme:1,tools:{theme:0,hammer:1,shuffle:1,hint:0}};
 assert(m.checkpointNative(checkpoint));assert.equal(m.state().seconds,125);assert.equal(m.state().score,200);assert.equal(m.state().tools.hint,0);
 now+=200000;m.tick();assert.equal(m.state().phase,'playing','native timer is owned by native game, not a clock running while closed');
 m=make();await m.check();assert.deepEqual(m.state().nativeSnapshot,checkpoint);assert.equal(m.state().seconds,125);
 assert(!m.settleNative('win',checkpoint),'an uncleared native board cannot claim a win');
 const cleared={...checkpoint,board:board.map(row=>row.map(()=>0)),timer:90,score:occupied*100};
 assert(m.settleNative('win',cleared));assert.equal(m.state().phase,'pending');assert(await m.submit());assert.equal(m.state().phase,'complete');assert(await m.claim());assert.equal(m.state().phase,'claimed');assert.equal(wallet.size,1);assert.equal(submits,1);assert(!await m.claim());
 console.log('native challenge checkpoint/reload, native timer ownership, verified clear, once-only reward PASS');
})().catch(e=>{console.error(e);process.exitCode=1});
