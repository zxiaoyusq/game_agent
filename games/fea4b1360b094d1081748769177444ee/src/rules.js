(() => {
  'use strict';
  const C=globalThis.TideContent;
  const own=(object,key)=>Object.hasOwn(object,key);
  const nat=(n,min=0)=>Number.isSafeInteger(n)&&n>=min;
  const area=s=>Math.min(2,Math.floor(s.done.length/3));
  const unlocked=(s,chain)=>own(C.supplies,chain)&&s.done.length>=C.supplies[chain].after;
  const pool=s=>s.done.length===9?[...C.regionalOrderPools[2],'beacon']:C.regionalOrderPools[area(s)];
  const name=i=>C.chains[i.chain][i.level-1];
  const same=(a,b)=>a&&b&&a.chain===b.chain&&a.level===b.level;
  const order=(s,templateId)=>({templateId,id:s.nextOrderId++});
  function fresh(now){
    return {schemaVersion:1,contentVersion:C.version,revision:0,board:[{id:1,chain:'glass',level:1},...Array(29).fill(null)],coins:0,energy:16,energyAtMs:now,nextItemId:2,nextOrderId:2,orders:{intro:{templateId:'intro',id:1},main:null,help:null},cursor:-1,introDone:false,done:[]};
  }
  function valid(s){
    if (!s||s.schemaVersion!==1||s.contentVersion!==C.version||!nat(s.revision)||!nat(s.coins)||!nat(s.energy)||s.energy>C.maxEnergy||!nat(s.energyAtMs)||!nat(s.nextItemId,2)||!nat(s.nextOrderId,2)||typeof s.introDone!=='boolean') return false;
    if (!Array.isArray(s.done)||s.done.length>C.projects.length||!s.done.every((id,i)=>id===C.projects[i].id)||(!s.introDone&&s.done.length)) return false;
    if (!Array.isArray(s.board)||s.board.length!==C.rows*C.cols) return false;
    const items=new Set();
    for(const i of s.board){
      if(i===null) continue;
      if(!i||!nat(i.id,1)||i.id>=s.nextItemId||items.has(i.id)||!unlocked(s,i.chain)||!nat(i.level,1)||i.level>5) return false;
      items.add(i.id);
    }
    const o=s.orders;
    if(!o||typeof o!=='object') return false;
    const check=(entry,t,min)=>entry&&entry.templateId===t&&nat(entry.id,min)&&entry.id<s.nextOrderId;
    if(!s.introDone) return s.cursor===-1&&s.nextOrderId===2&&s.coins===0&&o.main===null&&o.help===null&&check(o.intro,'intro',1)&&o.intro.id===1;
    if(o.intro!==null||!nat(s.cursor)||s.cursor>=pool(s).length) return false;
    const template=pool(s)[s.cursor];
    return !!(check(o.help,'help',2)&&check(o.main,template,2)&&o.main.id!==o.help.id&&C.orderTemplates[template].needs.every(([chain])=>unlocked(s,chain)));
  }
  function clock(s,now){
    if(!nat(now)) return s;
    if(now<s.energyAtMs) return {...s,energyAtMs:now};
    if(s.energy===C.maxEnergy) return s;
    const units=Math.min(C.maxEnergy-s.energy,Math.floor((now-s.energyAtMs)/C.period));
    if(!units) return s;
    const energy=s.energy+units;
    return {...s,energy,energyAtMs:energy===C.maxEnergy?now:s.energyAtMs+units*C.period};
  }
  function matches(s,entry){
    const used=[];
    for(const [chain,level] of C.orderTemplates[entry.templateId].needs){
      const index=s.board.findIndex((i,j)=>i&&i.chain===chain&&i.level===level&&!used.includes(j));
      if(index<0) return null;
      used.push(index);
    }
    return used;
  }
  function nextMain(s,start){
    const list=pool(s);
    for(let n=0;n<list.length;n++){
      const cursor=(start+n)%list.length;
      if(list[cursor]&&C.orderTemplates[list[cursor]].needs.every(([chain])=>unlocked(s,chain))){
        s.cursor=cursor; s.orders.main=order(s,list[cursor]); return;
      }
    }
  }
  function partner(s,index){
    const item=s.board[index];
    return item&&item.level<5?s.board.findIndex((i,j)=>j!==index&&same(i,item)):-1;
  }
  function step(old,a,now){
    const timed=clock(old,now);
    const s={...timed,board:[...timed.board],orders:{...timed.orders},done:[...timed.done]};
    function commit(source,ok,message,fx,index){
      if(source===old) return {state:old,ok,message,fx,index};
      const state={...source,revision:old.revision+1};
      if(!valid(state)) return source===timed?{state:old,ok:false,message:'Progress limit reached.'}:commit(timed,false,'Progress limit reached.');
      return {state,ok,message,fx,index};
    }
    const fail=message=>commit(timed,false,message);
    const pass=(message,fx,index)=>commit(s,true,message,fx,index);
    const at=j=>nat(j)&&j<s.board.length?s.board[j]:undefined;
    if(a.type==='tick') return commit(timed,true);
    if(a.type==='supply'){
      if(!unlocked(s,a.chain)) return fail('This supply is locked.');
      const index=s.board.indexOf(null);
      if(index<0) return fail('Board full — merge or discard an item.');
      if(!s.energy) return fail('Out of energy');
      if(s.energy===C.maxEnergy) s.energyAtMs=now;
      s.energy--; s.board[index]={id:s.nextItemId++,chain:a.chain,level:1};
      return pass(`${name(s.board[index])} added.`,null,index);
    }
    if(a.type==='move'||a.type==='quick'){
      let from=a.from,to=a.to;
      if(a.type==='quick'){
        to=a.to;
        const target=at(to);
        if(!target||target.id!==a.id) return fail('Choose an item first.');
        if(target.level===5) return fail('Max level');
        from=partner(s,to);
        if(from<0) return fail('No matching item yet.');
      } else if(!at(from)||at(from).id!==a.id||at(to)===undefined||((at(to)?.id??null)!==a.targetId)) return fail('Move canceled.');
      if(from===to) return fail('Choose another space.');
      const first=at(from),second=at(to);
      if(same(first,second)){
        if(first.level===5) return fail('Max level');
        s.board[from]=null; s.board[to]={id:s.nextItemId++,chain:first.chain,level:first.level+1};
        return pass(`Merged into ${name(s.board[to])}.`,'merge',to);
      }
      s.board[to]=first; s.board[from]=second;
      return pass(second?'Items swapped.':'Item moved.',null,to);
    }
    if(a.type==='discard'){
      if(!at(a.index)||at(a.index).id!==a.id) return fail('That item is no longer here.');
      s.board[a.index]=null; return pass('Item discarded.');
    }
    if(a.type==='deliver'){
      const slot=['intro','help','main'].find(key=>s.orders[key]?.id===a.id);
      if(!slot) return fail('That order is no longer active.');
      const current=s.orders[slot], used=matches(s,current), reward=C.orderTemplates[current.templateId].coins;
      if(!used) return fail('Not enough items');
      for(const index of used) s.board[index]=null;
      s.coins+=reward;
      if(slot==='intro'){
        s.introDone=true; s.orders.intro=null; s.orders.help=order(s,'help'); nextMain(s,0);
      } else if(slot==='help') s.orders.help=order(s,'help');
      else nextMain(s,s.cursor+1);
      return pass(`Delivered! +${reward} coins.`,'deliver');
    }
    if(a.type==='repair'){
      const project=C.projects[s.done.length];
      if(!s.introDone||!project||project.id!==a.id) return fail('That project is not available.');
      if(s.coins<project.cost) return fail('Not enough coins');
      const previous=area(s);
      s.coins-=project.cost; s.done.push(project.id);
      if(area(s)!==previous){nextMain(s,0); return pass('New area, new island order.','repair');}
      return pass(s.done.length===9?'Courtyard Restored':`${project.name} — complete!`,'repair');
    }
    return fail('Unknown action.');
  }
  const earned=s=>C.milestones.filter((_,i)=>[s.introDone,s.done.length>=1,s.done.length===9][i]);
  globalThis.TideRules={fresh,valid,step,clock,area,unlocked,pool,name,matches,partner,earned};
})();
