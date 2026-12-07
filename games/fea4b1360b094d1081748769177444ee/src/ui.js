(() => {
  'use strict';
  const C=TideContent,R=TideRules,art=globalThis.TideglassArt;
  const $=id=>document.getElementById(id);
  const el=(tag,className,text)=>{const node=document.createElement(tag);if(className)node.className=className;if(text)node.textContent=text;return node;};
  const makeButton=(text,action)=>{const b=el('button','',text); if(action)b.addEventListener('click',action);return b;};
  const itemId=i=>`item.${i.chain}.${i.level}`;
  function create(model,action){
    const cells=[],supplies={},orderCards={},areaButtons=[],projectCards=[];
    const board=$('board');
    for(let i=0;i<C.rows*C.cols;i++){
      const cell=makeButton('');cell.className='cell';cell.dataset.index=i;cell.tabIndex=i===0?0:-1;
      cell.append(el('span','badge'));cell.firstChild.setAttribute('aria-hidden','true');board.append(cell);cells.push(cell);
    }
    for(const [chain,supply] of Object.entries(C.supplies)){
      const button=makeButton('',()=>action({type:'supply',chain}));button.id=`supply-${chain}`;
      const icon=el('canvas');icon.dataset.draw=`supply.${chain}`;icon.setAttribute('aria-hidden','true');
      const label=el('span','',supply.short), lock=el('small');label.append(lock);button.append(icon,label);$('supplies').append(button);supplies[chain]={button,lock};
    }
    // 保留订单位按钮与焦点；同一次双击不能提交补发实例。
    function guard(event,callback){if(event.detail<=1&&!model.pressRepeat)callback();}
    for(const slot of ['intro','main','help']){
      const card=el('article','order'), title=el('h3'), needs=el('div','need-list');
      const label=el('div'), person=el('small');label.append(title,person);
      const button=makeButton('Deliver',event=>guard(event,()=>action({type:'deliver',id:Number(button.dataset.id)})));
      const reward=el('span','reward');button.append(reward);button.id=`deliver-${slot}`;card.append(label,needs,button);$('orders').append(card);
      orderCards[slot]={card,title,needs,person,button,reward};
    }
    C.areas.forEach((a,i)=>{
      const button=makeButton(a.name,()=>model.chooseArea(i));button.id=`area-${a.id}`;
      const label=el('small');button.append(label);$('areas').append(button);areaButtons.push({button,label});
      const cards=a.projects.map(p=>{
        const row=el('article','project'), label=el('div'), status=el('small');label.append(el('h3','',p.name),status);
        const button=makeButton('Repair',event=>guard(event,()=>action({type:'repair',id:p.id})));button.id=`repair-${p.id.replace('.','-')}`;
        row.append(label,button);$('projects').append(row);return {row,status,button,p};
      });projectCards.push(cards);
    });
    let raf=0,lastSaved=null,lastView=null,lastRegion=-1,paintError=false,lastFocus=0,feedbackTimeout;
    function paint(canvas,draw){
      const rect=canvas.getBoundingClientRect();if(!rect.width||!rect.height)return;
      const dpr=Math.min(devicePixelRatio||1,2), w=Math.round(rect.width*dpr), h=Math.round(rect.height*dpr);
      if(canvas.width!==w)canvas.width=w;if(canvas.height!==h)canvas.height=h;
      const ctx=canvas.getContext('2d');if(!ctx){artIssue('Canvas is unavailable. Item names are still available.');return;}
      ctx.setTransform(w/rect.width,0,0,h/rect.height,0,0);ctx.clearRect(0,0,rect.width,rect.height);draw(ctx,rect.width,rect.height,rect);
    }
    function artIssue(text){if(paintError)return;paintError=true;$('art-notice').textContent=text;$('art-notice').hidden=false;}
    function fallback(c,x,y,w,h){c.fillStyle='#699d88';c.fillRect(x+w*.22,y+h*.22,w*.56,h*.56);}
    function draw(c,id,x,y,w,h){try{if(art?.draw(c,id,x,y,w,h))return;}catch{/* 回退到基础形状 */}artIssue('Some artwork is unavailable. Using simple shapes.');fallback(c,x,y,w,h);}
    function drawYard(c,w,h,i){try{if(art?.drawYard(c,C.areas[i].id,count(i),0,0,w,h))return;}catch{/* 回退到基础形状 */}artIssue('Some artwork is unavailable. Using simple shapes.');fallback(c,0,0,w,h);}
    function count(i){return Math.max(0,Math.min(3,model.state.done.length-i*3));}
    function requestPaint(){if(!raf)raf=requestAnimationFrame(()=>{raf=0;
      paint($('board-art'),(c,w,h,r)=>{
        model.state.board.forEach((item,i)=>{
          if(!item)return;
          const box=cells[i].getBoundingClientRect(), x=box.left-r.left,y=box.top-r.top,k=Math.min(box.width,box.height);
          c.globalAlpha=model.drag?.index===i?.45:1;
          draw(c,itemId(item),x+(box.width-k)/2,y,k,k);
          c.globalAlpha=1;
          if(model.selection?.index===i)draw(c,'fx.select',x,y,box.width,box.height);
          if(model.mergeIndex===i)draw(c,'fx.merge',x,y,box.width,box.height);
        });
        const d=model.drag, item=d&&model.state.board[d.index];
        if(item){c.globalAlpha=.8;draw(c,itemId(item),d.x-r.left-24,d.y-r.top-24,48,48);c.globalAlpha=1;}
      });
      document.querySelectorAll('canvas[data-draw]').forEach(canvas=>paint(canvas,(c,w,h)=>{
        const id=canvas.dataset.draw;
        if(id==='preview'||id==='yard')drawYard(c,w,h,id==='preview'?0:model.region);else draw(c,id,0,0,w,h);
      }));
      paint($('feedback-art'),(c,w,h)=>{if(model.fx)draw(c,`fx.${model.fx}`,0,0,w,h);});
      if(!document.documentElement.dataset.ready)document.documentElement.dataset.ready='true';
    });}
    function notice(message,fx,index){
      if(!message)return;
      $('status').textContent=message;model.fx=fx;model.mergeIndex=fx==='merge'?index:null;
      $('feedback-art').hidden=!['deliver','repair'].includes(fx);
      clearTimeout(feedbackTimeout);feedbackTimeout=setTimeout(()=>{model.mergeIndex=null;model.fx=null;$('feedback-art').hidden=true;requestPaint();},650);requestPaint();
    }
    function focusCell(i){cells[lastFocus].tabIndex=-1;lastFocus=i;cells[i].tabIndex=0;cells[i].focus({preventScroll:true});}
    function time(now){const s=model.state;const seconds=Math.ceil(Math.max(0,C.period-(now-s.energyAtMs))/1000);$('timer').textContent=s.energy===20?'Full':`+1 in ${seconds}s`;}
    function render(){
      const s=model.state, view=model.view, region=model.region;
      $('coins').textContent=s.coins;$('energy').textContent=`${s.energy} / 20`;$('yard-count').textContent=`${s.done.length}/9`;time(Date.now());
      $('save-error').hidden=!model.storage.dirty||model.storage.blocked;
      $('work-view').hidden=view!=='work';$('yard-view').hidden=view!=='yard';
      $('work-tab').setAttribute('aria-pressed',view==='work');$('yard-tab').setAttribute('aria-pressed',view==='yard');
      const current=model.selection&&s.board[model.selection.index];
      cells.forEach((cell,i)=>{
        const item=s.board[i], label=`Row ${Math.floor(i/C.cols)+1}, column ${i%C.cols+1}: ${item?`${R.name(item)}, Level ${item.level}`:'Empty'}`;
        cell.setAttribute('aria-label',label);cell.title=label;cell.dataset.filled=!!item;cell.dataset.target=model.drag?.target===i;cell.setAttribute('aria-pressed',model.selection?.index===i);
        cell.firstChild.hidden=!item;cell.firstChild.textContent=item?`L${item.level}`:'';
      });
      $('selection').hidden=!current;if(current)$('selected-name').textContent=`${R.name(current)} · L${current.level}`;
      if(lastSaved!==s||lastView!==view||lastRegion!==region){
        $('spaces').textContent=`${s.board.filter(i=>!i).length} spaces free`;
        const hint=s.introDone?'Repair the gate.':R.matches(s,s.orders.intro)?'Deliver A Little Light.':s.board.filter(i=>i?.chain==='glass'&&i.level===1).length>=2?'Merge two Sea Shards.':'Tap Sea Glass Supply.';
        $('guide').hidden=s.done.length>0;
        const tag=el('b','','Field guide');$('guide').replaceChildren(tag,document.createTextNode(hint));
        for(const [chain,{button,lock}] of Object.entries(supplies)){
          const open=R.unlocked(s,chain);
          button.disabled=!open;lock.textContent=open?'':chain==='wood'?'After gate':'After porch';button.setAttribute('aria-label',`${C.supplies[chain].name}${open?'':`, locked ${lock.textContent.toLowerCase()}`}`);
        }
        for(const [slot,{card,title,needs,button,reward,person}] of Object.entries(orderCards)){
          const order=s.orders[slot];card.hidden=!order;if(!order)continue;
          const template=C.orderTemplates[order.templateId], ready=!!R.matches(s,order);
          if(Number(button.dataset.id)!==order.id){
            title.textContent=template.name;person.textContent=`${template.person} · ${slot==='help'?'Quick request':'Island order'}`;
            button.dataset.id=order.id;reward.textContent=`+${template.coins} coins`;
            needs.replaceChildren(...template.needs.map(([chain,level])=>{
              const line=el('span','need'), icon=el('canvas');icon.dataset.draw=`item.${chain}.${level}`;icon.setAttribute('aria-hidden','true');
              line.append(icon,document.createTextNode(`${C.chains[chain][level-1]} · L${level}`));return line;
            }));
          }
          button.classList.toggle('primary',ready);button.setAttribute('aria-disabled',!ready);button.setAttribute('aria-label',`Deliver ${template.name}, ${template.coins} coins`);
        }
        const active=C.areas[region];$('area-title').textContent=active.name;$('area-line').textContent=region>R.area(s)?`Finish ${C.areas[region-1].name} to open this area.`:active.line;
        $('area-count').textContent=`${count(region)}/3 restored`;$('yard-art').setAttribute('aria-label',`${active.name}, ${count(region)} of 3 repairs complete`);
        areaButtons.forEach(({button,label},i)=>{button.setAttribute('aria-pressed',i===region);label.textContent=i>R.area(s)?'Locked':`${count(i)}/3 restored`;});
        projectCards.forEach((cards,i)=>cards.forEach(({row,status,button,p})=>{
          row.hidden=i!==region;
          const complete=s.done.includes(p.id), next=s.introDone&&C.projects[s.done.length]?.id===p.id;
          status.textContent=complete?'Complete':next?`${p.cost} coins`:i>R.area(s)?'Area locked':!s.introDone?'Deliver A Little Light first':'Finish the previous project';
          button.disabled=!next;button.setAttribute('aria-disabled',!next||s.coins<p.cost);button.classList.toggle('primary',next&&s.coins>=p.cost);button.textContent=complete?'✓ Restored':'Repair';button.setAttribute('aria-label',complete?`${p.name}, restored`:`Repair: ${p.name}, ${p.cost} coins`);
        }));
        $('milestones').textContent=R.earned(s).map(m=>`✦ ${m.name}`).join('  ·  ');
        lastSaved=s;lastView=view;lastRegion=region;
      }
      requestPaint();
    }
    art?.loadOverrides().then(results=>{if(results.some(r=>!r.ok))artIssue('A local artwork replacement could not be loaded. Original artwork is shown.');requestPaint();});
    return {cells,board,render,notice,time,requestPaint,focusCell,get focusIndex(){return lastFocus;}};
  }
  globalThis.TideUI={create,$};
})();
