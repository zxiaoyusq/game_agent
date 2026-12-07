(() => {
  'use strict';
  function bind(model,ui,act,select){
    const {board,cells}=ui;
    let pending=null,lastTap=null,ignoreUntil=0;
    const getIndex=el=>el?.closest?.('.cell')?Number(el.closest('.cell').dataset.index):-1;
    const hit=(x,y)=>getIndex(document.elementFromPoint(x,y));
    function reset(){
      const old=pending;pending=null;model.drag=null;
      if(old&&board.hasPointerCapture(old.pointer))board.releasePointerCapture(old.pointer);
    }
    function cancel(){
      if(pending||model.drag)ignoreUntil=performance.now()+400;
      lastTap=null;reset();ui.render();
    }
    function quick(index){const item=model.state.board[index];if(item){const result=act({type:'quick',to:index,id:item.id});if(result.ok)select(null);}}
    function tap(index,allowDouble){
      const item=model.state.board[index], now=performance.now(), from=model.selection;
      if(allowDouble&&item&&from?.id===item.id&&lastTap?.id===item.id&&now-lastTap.at<320){lastTap=null;quick(index);return;}
      lastTap=null;
      if(from&&from.index!==index){
        const result=act({type:'move',from:from.index,to:index,id:from.id,targetId:item?.id??null});
        if(result.ok)select(null);
        return;
      }
      if(item){select({index,id:item.id});if(allowDouble)lastTap={id:item.id,at:now};}
    }
    document.addEventListener('pointerdown',e=>{
      if(pending&&e.pointerId!==pending.pointer){cancel();select(null);return;}
      if(!board.contains(e.target)&&!e.target.closest('#selection, #discard-dialog')){lastTap=null;select(null);}
    },true);
    board.addEventListener('pointerdown',e=>{
      if(!e.isPrimary||e.button!==0||pending)return;
      const index=getIndex(e.target);if(index<0)return;
      ignoreUntil=0;
      const item=model.state.board[index];
      pending={pointer:e.pointerId,index,id:item?.id,x:e.clientX,y:e.clientY,dragging:false,initial:model.state.board.map(i=>i?.id??null)};
    });
    document.addEventListener('pointermove',e=>{
      if(!pending||e.pointerId!==pending.pointer)return;
      if(!pending.dragging&&Math.hypot(e.clientX-pending.x,e.clientY-pending.y)<8)return;
      if(!pending.id){cancel();return;}
      if(!pending.dragging){pending.dragging=true;lastTap=null;board.setPointerCapture(e.pointerId);}
      model.drag={index:pending.index,target:hit(e.clientX,e.clientY),x:e.clientX,y:e.clientY};ui.render();
    });
    document.addEventListener('pointerup',e=>{
      if(!pending||e.pointerId!==pending.pointer)return;
      const old=pending, target=hit(e.clientX,e.clientY);reset();
      ignoreUntil=performance.now()+400;
      if(old.dragging){
        select(null);
        if(target>=0&&target!==old.index)act({type:'move',from:old.index,to:target,id:old.id,targetId:old.initial[target]});
        else ui.notice('Move canceled.');
      } else if(target===old.index){ui.focusCell(target);tap(target,true);}
      else {lastTap=null;select(null);ui.notice('Move canceled.');}
    });
    document.addEventListener('pointercancel',e=>{if(pending?.pointer===e.pointerId){cancel();select(null);}});
    board.addEventListener('lostpointercapture',e=>{if(pending?.pointer===e.pointerId){cancel();select(null);}});
    board.addEventListener('click',e=>{const i=getIndex(e.target);if(i>=0&&e.detail===0)tap(i,false);});
    board.addEventListener('keydown',e=>{
      const i=getIndex(e.target);if(i<0)return;
      let next=i;
      if(e.key==='ArrowLeft'&&i%6)next--;
      if(e.key==='ArrowRight'&&i%6<5)next++;
      if(e.key==='ArrowUp'&&i>=6)next-=6;
      if(e.key==='ArrowDown'&&i<24)next+=6;
      if(e.key.startsWith('Arrow')){e.preventDefault();ui.focusCell(next);return;}
      if(e.key.toLowerCase()==='m'){e.preventDefault();if(!e.repeat){lastTap=null;quick(i);}}
    });
    document.addEventListener('click',e=>{if(e.detail&&performance.now()<ignoreUntil&&board.contains(e.target)){e.stopImmediatePropagation();e.preventDefault();}},true);
    window.addEventListener('resize',()=>{if(pending){cancel();select(null);}ui.requestPaint();});
    return cancel;
  }
  globalThis.TideInput={bind};
})();
