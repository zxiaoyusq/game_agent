export const themeBase = 'public/assets/savanna/';
export const originalBase = 'defold/sources/game/art/';
export const fetchLocal = async (url, type='json') => {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${response.status}: ${url}`);
  return response[type]();
};
export const image = url => new Promise((resolve,reject) => {
  const img = new Image();
  img.onload = () => resolve(img);
  img.onerror = () => reject(new Error(`Cannot decode ${url}`));
  img.src=url;
});
export async function loadArt() {
  const map = await fetchLocal(themeBase+'skin-map.json');
  // 精简发行包只装载新版位图。原画对比开关仅在工程预览中可用。
  const theme = map.originalArt === false || !new URLSearchParams(location.search).has('original-art');
  const frames = new Map(), pictures = new Map(), originals = new Map();
  const raw = (atlas, name) => `images/${atlas}/${name}.png`;
  const fallback = (atlas,name) => {
    const url=raw(atlas,name);
    if (!originals.has(url)) {
      const entry={}; originals.set(url,entry);
      entry.ready=image(originalBase+url).then(img=>entry.img=img).catch(()=>null);
    }
    return originals.get(url);
  };
  await Promise.all(Object.entries({...map.wholeImages,...map.sheets}).map(async ([id,def])=>{
    if (!theme) return;
    pictures.set(id,await image(themeBase+def.file));
  }));
  for (const [sheet,names] of Object.entries(map.indices)) names.forEach((name,i)=>frames.set(name,[sheet,i]));
  for (const range of map.originalFrameRanges) for (let i=0;i<range.count;i++) {
    frames.set(range.prefix+String(i+range.suffixStart).padStart(2,'0'),[range.sheet,range.startIndex+i]);
  }
  // 第二地区与教学组共用 Lua 编号，显示时按地区选用独立图案，配对仍交给 Lua。
  const extra=map.tileFrameContract.extraEggRow;
  map.tileFrameContract.eggNumbersByCollectionAndNum[extra.collection].forEach((id,i)=>{
    frames.set('extra_egg_'+String(id).padStart(2,'0'),['eggs',extra.startIndex+i]);
  });
  for (const [name,source] of Object.entries(map.aliases)) frames.set(name,frames.get(source));
  const bkgFrames=new Set(map.tileFrameContract.bkgTerrainExceptions);
  if (!theme) {
    const names=[...frames].filter(([name,[sheet]])=>sheet!=='interface'&&sheet!=='flora'&&name!=='reeds'&&!(name in map.aliases)&&!name.startsWith('extra_')).map(([name])=>name);
    await Promise.all([
      fallback('collections','part_star').ready,
      fallback('bkg','play_board').ready, fallback('bkg','back_part').ready,
      ...names.map(name=>fallback(bkgFrames.has(name)?'bkg':'collections',name).ready)
    ]);
  }
  function frameInfo(name) {
    const f=frames.get(name);
    if (!f) return;
    const [sheet,i]=f, spec=map.sheets[sheet], [w,h]=spec.cell;
    return {sheet,img:pictures.get(sheet),x:i%spec.columns*w,y:Math.floor(i/spec.columns)*h,w,h,size:spec.size,file:spec.file};
  }
  function frame(ctx,name,x,y,w,h=w,angle=0,original,col) {
    const f=frameInfo(theme && col===extra.collection && name.startsWith("egg_") ? "extra_"+name : name);
    const img=theme ? f?.img : fallback(...(original ?? [bkgFrames.has(name)?'bkg':'collections',name])).img;
    if (!img) return false;
    ctx.save(); ctx.translate(x,y); ctx.rotate(angle);
    if (f?.img) ctx.drawImage(img,f.x,f.y,f.w,f.h,-w/2,-h/2,w,h);
    else {
      const scale=Math.min(w/img.width,h/img.height);
      const iw=img.width*scale, ih=img.height*scale;
      ctx.drawImage(img,-iw/2,-ih/2,iw,ih);
    }
    ctx.restore();
    return true;
  }
  function buttonIcon(name) {
    const f=frameInfo(name);
    const element=document.createElement('span');
    element.className='icon'; element.setAttribute('aria-hidden','true');
    if (f?.img) {
      element.style.backgroundImage=`url('${themeBase+f.file}')`;
      element.style.backgroundSize=`${100*f.size[0]/f.w}% ${100*f.size[1]/f.h}%`;
      element.style.backgroundPosition=`${100*f.x/(f.size[0]-f.w||1)}% ${100*f.y/(f.size[1]-f.h||1)}%`;
    } else {
      const original=Object.entries(map.guiAliases).find(([,v])=>v===name)?.[0];
      if (original) element.style.backgroundImage=`url('${originalBase}images/${original}.png')`;
      else element.classList.add('icon-unmapped');
    }
    return element;
  }
  function board(ctx,x,y,w,h) {
    const img=pictures.get('bkg/play_board');
    if (!img) {
      const old=fallback('bkg','play_board').img;
      if(old) ctx.drawImage(old,x,y,w,h);
      return;
    }
    const spec=map.wholeImages['bkg/play_board'];
    const [l,t,r,b]=spec.sourceInsetsLTRB, [L,T,R,B]=spec.targetInsetsLTRBAtDesignScale;
    const sx=[0,l,img.width-r,img.width],sy=[0,t,img.height-b,img.height];
    const dx=[x,x+L,x+w-R,x+w],dy=[y,y+T,y+h-B,y+h];
    for (let row=0;row<3;row++) for (let col=0;col<3;col++) {
      ctx.drawImage(img,sx[col],sy[row],sx[col+1]-sx[col],sy[row+1]-sy[row],dx[col],dy[row],dx[col+1]-dx[col],dy[row+1]-dy[row]);
    }
  }
  // 只替换骨骼引用的位图，保留版本内原有的插槽、关键帧和蒙皮。
  const rigImage=name=>image(theme ? themeBase+'rig/'+(map.rigAliases[name]??name)+'.webp'
    : originalBase+'images/gui_animations/'+name+'.png');
  return {map,pictures,frame,buttonIcon,board,fallback,theme,rigImage};
}
