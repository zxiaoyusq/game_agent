import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const source = readFileSync(new URL('../game/harvest-week.js',import.meta.url),'utf8');
function load() { const window = new EventTarget(); runInNewContext(source,{window}); return window.HarvestWeek; }
const auth = {status:'authorized',scope:'sandbox',player:'self',country:'NG',countries:['NG','IN'],week:40};
const row = {rank:1,name:'Test',points:10,player:'self'};
const port = read => ({authorize:async()=>auth,verify:async()=>true,read});
const observe = session => {const states=[];session.subscribe(s=>states.push(s)); return states;};
test('production capabilities disabled; absent service does not invent an empty board',async()=>{
 const week=load(); assert.equal(Object.values(week.capabilities).some(Boolean),false);
 const s=week.session(); const states=observe(s); await s.open(); assert.equal(states.at(-1).kind,'unavailable');
 assert.equal(await s.acknowledge({id:'x'}),false);
});
test('verified board only; late result cannot replace another country',async()=>{
 let late, started; const reading=new Promise(r=>{started=r;});
 const s=load().session(port(async q => q.country==='NG' ? new Promise(r=>{late=r;started();}) : {status:'confirmed',country:'IN',week:40,rows:[]}));
 const states=observe(s); const first=s.open(); await reading; await s.read('top','IN');
 late({status:'confirmed',country:'NG',week:40,rows:[row],self:row}); await first;
 assert.equal(states.at(-1).country,'IN'); assert.equal(states.at(-1).rows.length,0); s.dispose();
});
test('history rejects foreign, future, unowned and unfrozen rank',async()=>{
 const frozen={country:'NG',week:39,player:'self',status:'frozen',rank:2};
 const s=load().session(port(async q=>({status:'confirmed',country:q.country,week:q.week,rows:[row],self:row,history:[frozen,{...frozen,country:'IN'},{...frozen,player:'other'},{...frozen,week:40},{...frozen,week:38,status:'finalizing'},{...frozen,week:37,status:'pending'}]})));
 const states=observe(s); await s.open(); await s.read('history');
 assert.equal(states.at(-1).history.map(r=>r.week).join(','),'39,38'); s.dispose();
});
test('authorization denial and non-current weekly snapshot are not empty boards',async()=>{
 for(const [adapter,result] of [[{authorize:async()=>({status:'denied'})},'denied'],[port(async()=>({status:'confirmed',country:'NG',week:39,rows:[]})),'unavailable']]) {
  const s=load().session(adapter); const states=observe(s); await s.open(); assert.equal(states.at(-1).kind,result); s.dispose();
 }
});
