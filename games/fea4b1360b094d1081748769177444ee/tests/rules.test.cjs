const {test}=require('node:test');
const A=require('node:assert/strict');
require('../src/content.js');require('../src/rules.js');require('../src/storage.js');
const R=TideRules,C=TideContent;
const T=1000;
const supply=(chain='glass')=>({type:'supply',chain});
const send=(id)=>({type:'deliver',id});
const repair=(id)=>({type:'repair',id});
function play(){let s=R.fresh(T),t=T,cost=0;return {get s(){return s;},get cost(){return cost;},act(a,expect=true){const r=R.step(s,a,t);A.equal(r.ok,expect,r.message);s=r.state;A.ok(R.valid(s));if(r.ok&&a.type==='supply')cost++;return r;},addTime(ms){t+=ms;},craft(chain,level){if(level===1){if(!s.energy){t+=C.period;}this.act(supply(chain));return s.board.findLastIndex(i=>i?.id===s.nextItemId-1);}const from=this.craft(chain,level-1),to=this.craft(chain,level-1);this.act({type:'move',from,to,id:s.board[from].id,targetId:s.board[to].id});return to;}};}
test('完整九项经济路线、旧主单作废和后续 L5 及常驻单',()=>{
  const p=play();p.act(send(1),false);p.act(supply('wood'),false);p.act(supply());p.act({type:'quick',to:0,id:1});A.equal(p.s.board[0].level,2);
  p.act(send(1));A.equal(p.s.coins,12);p.act(send(1),false);p.act(repair('porch.1'));p.act(repair('porch.1'),false);p.act(repair('porch.2'),false);A.equal(p.s.coins,0);
  const help=p.s.orders.help.id;let total=12;
  for(const project of C.projects.slice(1)){
    const entry=p.s.orders.main, template=C.orderTemplates[entry.templateId];
    for(const [chain,level] of template.needs)p.craft(chain,level);
    p.act(send(entry.id));p.act(send(entry.id),false);const issued=p.s.orders.main.id;total+=template.coins;
    p.act(repair(project.id));A.equal(p.s.coins,0);
    if(['porch.3','walk.3'].includes(project.id)){p.act(send(issued),false);A.notEqual(p.s.orders.main.id,issued);}
    A.equal(p.s.orders.help.id,help);
  }
  A.equal(total,206);A.equal(p.cost,43);A.equal(p.s.done.length,9);A.equal(R.earned(p.s).at(-1).id,'restored');
  for(let i=0;i<3;i++){const entry=p.s.orders.main;for(const [chain,level] of C.orderTemplates[entry.templateId].needs)p.craft(chain,level);p.act(send(entry.id));}
  A.equal(p.s.orders.main.templateId,'beacon');p.craft('glass',1);p.act(send(help));p.act(send(help),false);
  const fifth=p.craft('glass',5);A.equal(p.s.board[fifth].level,5);p.act({type:'quick',to:fifth,id:p.s.board[fifth].id},false);p.act(send(p.s.orders.main.id));
});
test('满盘/零能、废弃、顶级、移动交换及失效目标',()=>{
  const s=R.fresh(T);s.board=Array.from({length:30},(_,i)=>({id:i+1,chain:'glass',level:i<2?5:1}));s.nextItemId=31;s.energy=0;
  const step=(act,now=T)=>R.step(s,act,now);
  A.equal(step(supply()).message,'Board full — merge or discard an item.');A.equal(step(supply()).state,s);
  A.equal(step({type:'move',from:0,to:1,id:1,targetId:2}).message,'Max level');
  A.equal(step({type:'move',from:0,to:2,id:1,targetId:999}).state,s);
  const swap=step({type:'move',from:0,to:2,id:1,targetId:3}).state;A.equal(swap.board[0].id,3);A.equal(swap.board[2].id,1);
  const merged=step({type:'move',from:2,to:3,id:3,targetId:4}).state;A.equal(merged.board[2],null);A.deepEqual(merged.board[3],{id:31,chain:'glass',level:2});
  const empty=step({type:'discard',index:0,id:1}).state;A.equal(empty.coins,0);A.equal(R.step(empty,supply(),T).message,'Out of energy');
  const moved=R.step(empty,{type:'move',from:1,to:0,id:2,targetId:null},T).state;A.equal(moved.board[0].id,2);A.equal(moved.board[1],null);
  A.equal(step(send(1)).message,'Not enough items');
});
test('时钟余数、满值重计、倒拨与前跳上限',()=>{
  const s=R.fresh(T);A.equal(R.clock(s,T+29999),s);A.equal(R.clock(s,T+30000).energy,17);
  const partial=R.clock(s,T+45000);A.equal(partial.energy,17);A.equal(partial.energyAtMs,T+30000);A.equal(R.clock(partial,T+60000).energy,18);
  const full=R.clock(partial,T+99999999);A.equal(full.energy,20);A.equal(R.clock(full,T+100000000),full);
  const paid=R.step(full,supply(),T+100001000).state;A.equal(paid.energyAtMs,T+100001000);A.equal(paid.energy,19);
  const back=R.clock(paid,T);A.equal(back.energy,19);A.equal(back.energyAtMs,T);A.equal(R.clock(back,T+30000).energy,20);
});
test('双槽单快照、写入失败回退、损坏和未来版本保护',()=>{
  const m=new Map();let fail=false;
  const db=()=>({getItem:k=>m.get(k)??null,setItem(k,v){if(fail)throw Error('quota');m.set(k,v);}});
  const S=TideStorage, saved=S.open(db,T), p=play();p.act(supply());saved.save(p.s);p.act({type:'quick',to:0,id:1});saved.save(p.s);
  const a=m.get(S.keys[0]),b=m.get(S.keys[1]);p.act(send(1));fail=true;A.equal(saved.save(p.s),false);A.ok(saved.dirty);A.equal(m.get(S.keys[0]),a);A.equal(m.get(S.keys[1]),b);A.equal(S.open(db,T).initial.coins,0);
  fail=false;A.ok(saved.save(p.s));A.equal(S.open(db,T).initial.coins,12);
  m.set(S.keys[0],'{');A.equal(S.open(db,T).notice,'Recovered an earlier save.');A.equal(S.open(db,T).initial.coins,0);
  m.set(S.keys[1],'{');A.equal(S.open(db,T).notice,'Save unreadable. Starting fresh.');
  const newer=JSON.stringify({schemaVersion:2});m.set(S.keys[0],newer);const blocked=S.open(db,T);A.ok(blocked.blocked);A.equal(blocked.save(p.s),false);A.equal(m.get(S.keys[0]),newer);
  A.equal(R.valid({...p.s,board:[p.s.board[0]]}),false);
  A.equal(R.valid({...p.s,done:['porch.2']}),false);
  A.equal(R.valid({...R.fresh(T),board:[{id:2,chain:'glass',level:1},...Array(29).fill(null)]}),false);
  A.equal(R.valid({...R.fresh(T),board:[{id:1,chain:'wood',level:1},...Array(29).fill(null)]}),false);
});
