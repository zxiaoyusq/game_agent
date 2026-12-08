/* 程序化美术母版：只返回绘制指令，无引擎、计时器、输入或游戏状态依赖。左上原点，Y 向下。 */
(function(root){
  'use strict';
  const ink={night:'#080E1A',well:'#0B1524',panel:'#132337',grid:'#203044',frame:'#395368',text:'#EEF5FF',muted:'#A2B5C8',wire:'#172C3C',cyan:'#4DE8EF',alert:'#FFA369'};
  const colors={I:'#4DE8EF',O:'#F6D664',T:'#BE91FF',J:'#729EFF',L:'#FFA369',S:'#68DE99',Z:'#FF81AD'};
  const poly=(color,points,alpha=1)=>({kind:'fill',color,points,alpha});
  const line=(color,width,points,alpha=1)=>({kind:'line',color,width,points,alpha});
  const box=(c,x,y,w,h,a=1)=>poly(c,[x,y,x+w,y,x+w,y+h,x,y+h],a);
  // 32×32 母版；上电端子偏左，切口在右上；小尺寸下保留粗短的铜排。
  function cell(id,state='fixed'){
    const c=colors[id]; if(!c)return [];
    if(state==='ghost')return [[3,12,3,7,7,3,13,3],[19,3,25,3,29,7,29,12],[29,20,29,29,20,29],[12,29,3,29,3,20]].map(p=>line('#ACC8D9',1.6,p));
    const shell=[1,5,5,1,24,1,31,8,31,27,27,31,1,31];
    const ops=[poly(c,shell),poly(ink.night,[3,6,6,3,23,3,29,9,29,26,26,29,3,29],state==='active'?.17:.40),poly(ink.night,[3,22,11,22,15,18,29,18,29,26,26,29,3,29],.34),line(c,1.3,[5,21,10,21,14,17,26,17],.8),box(c,6,7,9,2.5),box(c,17,7,2,2.5)];
    if(state==='active')ops.push(line('#F6FFFF',2,[2,6,6,2,23,2,29,8]));
    return ops;
  }
  // 尺度单位同格宽。负载以可见堆顶行定位；空盘传 null，不点亮。
  function rack(size,top=null){
    const w=size*10,h=size*20,hot=top!==null&&top<4;
    let a=[box(ink.panel,-12,-6,w+20,h+12),box(ink.well,0,0,w,h)];
    for(let i=0;i<=10;i++)a.push(line(ink.grid,.75,[i*size,0,i*size,h]));
    for(let i=0;i<=20;i++)a.push(line(ink.grid,.75,[0,i*size,w,i*size]));
    for(let i=0;i<20;i++)a.push(box(i===top?(hot?ink.alert:ink.cyan):ink.frame,-9,i*size+size*.43,i%5===0?7:4,i===top?3:2));
    for(const x of [0,w])for(const y of [0,h]){const dx=x?-1:1,dy=y?-1:1;a.push(line(ink.muted,2,[x+dx*13,y,x,y,x,y+dy*12]));}
    return a;
  }
  // 馈线徽记：三条进线、断路开关和输出母线。128×56，空白区域完全透明。
  function feeder(){return [line(ink.frame,2,[2,9,29,9,46,26,65,26]),line(ink.frame,2,[2,26,65,26]),line(ink.frame,2,[2,43,29,43,46,26]),box(ink.cyan,63,22,7,7),line(ink.cyan,3,[68,24,82,11]),box(ink.cyan,85,22,7,7),line(ink.frame,2,[92,26,124,26]),line(ink.frame,2,[104,26,118,40,124,40])];}
  const motion={dropMs:80,lockMs:90,lineMs:140,dropTrailCells:1.25};
  root.SubstationPlates=Object.freeze({ink,colors,cell,rack,feeder,motion});
})(globalThis);
