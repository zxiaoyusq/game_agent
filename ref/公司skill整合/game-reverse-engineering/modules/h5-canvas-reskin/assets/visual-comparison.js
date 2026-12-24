if(data.visual){
  const v=data.visual, rows=v.rows, total=rows.length;
  $('visual-board').hidden=false;
  text('visual-build',v.build?'构建 '+v.build:'构建待登记');
  const number=fn=>rows.filter(fn).length;
  const existing=number(r=>!r.new_reason);
  for(const [title,n,all] of [['原版实拍',number(r=>!!r.previews.original),existing],
        ['GPT 稿已确认',number(r=>r.approved),total],['本版真机图',number(r=>r.device_verified),total],
        ['还原复核通过',number(r=>!r.issues.length),total]]){
    const card=el('div',title);card.append(el('b',n+' / '+all));$('visual-totals').append(card);
  }
  text('visual-scope',[v.scope,'共 '+total+' 个界面状态，新增 '+(total-existing)+' 个',...v.issues].filter(Boolean).join(' · '));
  $('visual-detail').hidden=!total;
  const modal=$('visual-zoom'), slider=$('visual-split'), overlay=el('img'),baseImage=el('img');
  overlay.id='visual-over';baseImage.id='visual-base';
  function split(){overlay.style.clipPath='inset(0 '+(100-Number(slider.value))+'% 0 0)';}
  slider.oninput=split;
  $('visual-close').onclick=()=>modal.close();
  modal.addEventListener('close',()=>{$('visual-stage').replaceChildren();baseImage.removeAttribute('src');overlay.removeAttribute('src');});
  function zoom(title,src,other){
    text('visual-caption',title);baseImage.src=src;baseImage.alt=title;$('visual-stage').replaceChildren(baseImage);
    $('visual-slider').hidden=overlay.hidden=!other;
    if(other){$('visual-stage').append(overlay);overlay.src=other;overlay.alt='实机图';slider.value='50';split();}
    modal.showModal();
  }
  const list=$('visual-rows'), filter=$('visual-filter'), query=$('visual-query');
  for(const status of new Set(rows.map(row=>row.status)))filter.add(new Option(status,status));
  function search(){
    let shown=0;
    const term=query.value.trim().toLowerCase();
    [...list.children].forEach((box,i)=>{
      const r=rows[i],ok=!filter.value||(filter.value==='open'?r.issues.length>0:r.status===filter.value);
      box.hidden=!ok||![r.id,r.name,r.state,r.trigger,...r.items].join(' ').toLowerCase().includes(term);
      if(!box.hidden)shown++;
    });
    text('visual-found','显示 '+shown+' / '+total);
  }
  rows.forEach((r,i)=>{
    const box=el('article',undefined,'visual-case'), head=el('div',undefined,'row visual-head');
    const name=[r.name,r.state].filter(Boolean).join(' · ');
    head.append(el('h3',String(i+1).padStart(2,'0')+'　'+name),
                el('span',r.status,'tag'+(r.issues.length?' waiting':'')));
    box.append(head,el('p',[r.id,r.items.length?'清单 '+r.items.join(' / '):'',r.trigger].filter(Boolean).join(' · '),'small muted'));
    const grid=el('div',undefined,'triplet');
    const cap={device:'真机','aha-device':'AHA 真机',browser:'浏览器',emulator:'模拟器'}[r.capture]||'来源待核';
    const approved=r.approved?'用户已确认':'待确认';
    for(const [k,label,desc,empty] of [
      ['original','原版实拍',[r.original_build,r.original_source],r.new_reason?'原版无此界面 · '+r.new_reason:'待采集原图'],
      ['target',r.previews.target&&!r.gpt?'目标图 · 来源待核':'GPT 换皮效果图',[r.version, r.previews.target?approved:''],'待绘制效果图'],
      ['current',r.previews.current&&!r.device_verified?'换皮后截图 · '+cap:'换皮后实机截图',[r.previews.current?cap:'',r.build,r.device,r.viewport,r.source],'待合入并实机拍摄']]){
      const fig=el('figure'),src=r.previews[k],slot=el(src?'button':'div',undefined,'slot');
      if(src){
        slot.type='button';slot.setAttribute('aria-label','放大 '+name+' '+label);
        slot.append(image(src,name+' · '+label));slot.onclick=()=>zoom(name+' · '+label,src);
      }else slot.append(el('div',empty,'empty'));
      fig.append(el('figcaption',label),slot,el('p',desc.filter(Boolean).join(' · '),'small muted'));grid.append(fig);
    }
    box.append(grid);
    const same=r.review.key===r.review_key;
    if(r.review.note)box.append(el('p',(same?'核对记录':'旧版记录，需重验')+' · '+r.review.note,'small'));
    if(r.previews.current){
      const detail=el('details');
      detail.append(el('summary','七项还原复核'));
      for(const [k,label] of Object.entries({layout:'布局与镜头',art:'美术与材质',type:'字体与排版',controls:'控件与触控',layers:'层次与遮罩',feedback:'动效与反馈',fit:'屏幕适配'})){
        const verdict=same?r.review.checks?.[k]:null;
        detail.append(el('p',label+' · '+(verdict===true?'已核对通过':verdict===false?'待修复':'待核对'),'small'));
      }
      box.append(detail);
    }
    if(r.issues.length)box.append(el('p',[r.review.differences,r.issues.join('、'),r.next?'下一步 · '+r.next:''].filter(Boolean).join(' / '),'gap small'));
    const actions=el('div',undefined,'row');
    function action(label,fn){const b=el('button',label);b.type='button';b.onclick=fn;actions.append(b);}
    if(r.previews.target&&r.previews.current)action('滑动对照效果图与实机',()=>zoom(name,r.previews.target,r.previews.current));
    if(r.gpt&&r.previews.target&&!r.approved&&r.version&&r.inventory&&!s.paused)
      action('确认此屏效果图并生成回传单',()=>stage('feedback',{target:r.id,text:'确认本屏 GPT 效果图 '+r.id+' · '+r.version+' · SHA-256 '+r.hashes.target}));
    const tip=el('details'),field=el('textarea'),send=el('button','生成本屏反馈单');
    field.placeholder='写下需要修改的具体位置与差异';field.setAttribute('aria-label',name+' 反馈');
    send.type='button';send.onclick=()=>{if(field.value.trim())stage('feedback',{target:r.id,text:[r.id,r.version,r.build,field.value.trim()].filter(Boolean).join(' · ')});else field.focus();};
    tip.append(el('summary','反馈此屏'),field,send);
    box.append(actions,tip);list.append(box);
  });
  filter.onchange=query.oninput=search;search();
}