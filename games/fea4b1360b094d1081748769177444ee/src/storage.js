(() => {
  'use strict';
  const R=globalThis.TideRules, keys=['tideglass.save.a','tideglass.save.b'];
  function open(getStorage,now){
    let latest=-1, blocked=false, dirty=false, notice='', damaged=false, state=null;
    for(let i=0;i<keys.length;i++){
      try {
        const raw=getStorage().getItem(keys[i]);
        if(raw===null) continue;
        const value=JSON.parse(raw);
        if(Number.isSafeInteger(value?.schemaVersion)&&value.schemaVersion>1){blocked=true;continue;}
        if(!R.valid(value)){damaged=true;continue;}
        if(state&&value.revision===state.revision) damaged=true;
        if(!state||value.revision>state.revision){state=value;latest=i;}
      } catch (error) {
        if(error instanceof SyntaxError) damaged=true;
        else dirty=true;
      }
    }
    if(blocked) notice='Save version is newer. Progress will not be saved.';
    else if(damaged) notice=state?'Recovered an earlier save.':'Save unreadable. Starting fresh.';
    function save(value){
      if(blocked) return false;
      try {
        const next=latest===0?1:0;
        getStorage().setItem(keys[next],JSON.stringify(value));
        latest=next; dirty=false; return true;
      } catch {dirty=true;return false;}
    }
    return {initial:state??R.fresh(now),notice,save,get blocked(){return blocked;},get dirty(){return dirty;}};
  }
  globalThis.TideStorage={open,keys};
})();
