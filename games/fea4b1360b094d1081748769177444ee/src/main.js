(() => {
  'use strict';
  const R=TideRules, {$}=TideUI;
  const storage=TideStorage.open(()=>window.localStorage,Date.now());
  const model={storage,state:storage.initial,view:'work',region:R.area(storage.initial),selection:null,drag:null,fx:null,mergeIndex:null,pressRepeat:false};
  const ui=TideUI.create(model,act);
  function select(selection){if(model.selection===selection)return;model.selection=selection;ui.render();}
  function act(action){
    const previous=model.state, result=R.step(previous,action,Date.now());
    if(result.state!==previous){
      model.state=result.state;storage.save(result.state);
      if(model.selection&&result.state.board[model.selection.index]?.id!==model.selection.id)model.selection=null;
      if(action.type==='repair'&&R.area(previous)!==R.area(result.state))model.region=R.area(result.state);
      ui.render();
      if(result.ok&&action.type==='deliver'&&previous.orders.intro?.id===action.id)$('yard-tab').focus({preventScroll:true});
      if(result.ok&&action.type==='repair'){
        const next=TideContent.projects[result.state.done.length];
        const id=next&&`repair-${next.id.replace('.','-')}`;
        (id?$(id):$('yard-tab')).focus({preventScroll:true});
      }
    }
    if(result.message==='Out of energy')ui.notice(`Out of energy — ${$('timer').textContent}.`);
    else ui.notice(result.message,result.fx,result.index);
    return result;
  }
  const cancel=TideInput.bind(model,ui,act,select);
  function to(view){
    cancel();select(null);model.view=view;
    if(view==='yard')model.region=R.area(model.state);
    ui.render();
  }
  model.chooseArea=i=>{model.region=i;ui.render();};
  $('work-tab').onclick=()=>to('work');$('yard-tab').onclick=()=>to('yard');$('visit').onclick=()=>{to('yard');$('yard-tab').focus();};
  if(storage.notice){$('save-notice').textContent=storage.notice;$('save-notice').hidden=false;}
  $('retry').onclick=()=>{const ok=storage.save(model.state);ui.render();ui.notice(ok?'Progress saved.':'Progress not saved');};
  const dialog=$('discard-dialog');let candidate;
  $('discard').onclick=()=>{
    const selected=model.selection;if(!selected)return;
    const item=model.state.board[selected.index];if(item?.id!==selected.id)return;
    candidate=selected;dialog.returnValue='cancel';$('discard-item').textContent=`${R.name(item)} · Level ${item.level}`;dialog.showModal();
  };
  dialog.addEventListener('close',()=>{
    if(dialog.returnValue==='discard'&&candidate){act({type:'discard',...candidate});ui.focusCell(candidate.index);}
    else if(!$('selection').hidden)$('discard').focus();
    candidate=null;
  });
  $('clear').onclick=()=>{const index=model.selection?.index;select(null);if(index!==undefined)ui.focusCell(index);};
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&!dialog.open){cancel();select(null);}
    if(['Enter',' '].includes(e.key)&&e.repeat){model.pressRepeat=true;e.preventDefault();}
  },true);
  document.addEventListener('keyup',()=>{model.pressRepeat=false;});
  window.addEventListener('blur',()=>{model.pressRepeat=false;cancel();});
  function tick(){act({type:'tick'});ui.time(Date.now());}
  document.addEventListener('visibilitychange',()=>{if(document.hidden){cancel();select(null);}else tick();});
  window.addEventListener('pageshow',tick);
  setInterval(()=>{if(!document.hidden)tick();},250);
  tick();ui.render();
})();
