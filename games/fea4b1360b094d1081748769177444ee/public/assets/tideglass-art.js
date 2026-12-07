/* 潮汐小筑 · 原创 Canvas 视觉配方；不读规则、存档或时钟。 */
(() => {
  'use strict';
  const palette = Object.freeze({ paper:'#F5EDDC', surface:'#FFF8E9', ink:'#203B37', sea:'#267C75', coral:'#DC714F', edge:'#B8AE94', focus:'#174D5C', muted:'#55635B', danger:'#8F3D32' });
  const glass = ['#3D9D90','#A9E0C9','#205D61'];
  const wood = ['#BA7650','#F0C987','#653F32'];
  const plant = ['#699A4E','#C2D782','#365C37'];
  const paths = new Map();
  function shape(c,d,fill,stroke,width=3) {
    if (!paths.has(d)) paths.set(d,new Path2D(d));
    const p=paths.get(d);
    if (fill) { c.fillStyle=fill; c.fill(p); }
    if (stroke) { c.strokeStyle=stroke; c.lineWidth=width; c.stroke(p); }
  }
  function oval(c,x,y,rx,ry,fill,stroke,width=3) {
    c.beginPath(); c.ellipse(x,y,rx,ry,0,0,Math.PI*2);
    if (fill) { c.fillStyle=fill; c.fill(); }
    if (stroke) { c.strokeStyle=stroke; c.lineWidth=width; c.stroke(); }
  }
  function line(c,d,stroke,width) { shape(c,d,null,stroke,width); }
  function cut(c,d,col) { shape(c,d,col[0],col[2],4); }
  function leaf(c,x,y,s,flip=false,col=plant) {
    c.save(); c.translate(x,y); c.scale(flip?-s:s,s);
    cut(c,'M0 0 Q-2 -29 34 -31 Q36 -8 0 0Z',col);
    line(c,'M5 -4 L26 -23',col[1],3); c.restore();
  }
  function shadow(c) { oval(c,64,107,42,6,'#203B3727'); }
  const items = {
    glass:[
      c=>{ cut(c,'M20 83 L34 38 L70 22 L106 51 L94 94 L56 103Z',glass); shape(c,'M35 40 L70 26 L96 47 L57 54 L24 79Z',glass[1]); line(c,'M56 99 L57 54 L101 52 M38 82 L42 68',glass[2],3); },
      c=>{ cut(c,'M18 72 Q13 49 39 31 Q58 16 86 28 Q110 37 111 65 Q114 93 86 100 L46 103 Q23 99 18 72Z',glass); shape(c,'M24 64 Q26 39 55 30 Q81 22 100 46 Q67 37 44 62 Q35 69 24 64Z',glass[1]); line(c,'M40 90 Q63 97 91 86',glass[2],3); },
      c=>{ oval(c,64,27,10,13,palette.paper,glass[2],4); cut(c,'M64 37 Q51 54 35 70 Q24 90 49 104 Q63 114 82 103 Q105 89 91 69Z',glass); shape(c,'M61 48 Q52 64 43 75 Q37 86 49 91 L59 84Z',glass[1]); line(c,'M65 59 L65 102 M68 62 L88 83',glass[2],3); },
      c=>{ cut(c,'M16 34 L105 25 L112 94 L22 104Z',['#CFA575','#F1CB9C',wood[2]]); cut(c,'M25 40 L99 32 L104 87 L29 95Z',glass); shape(c,'M28 43 L54 39 L57 62 L32 74Z',glass[1],glass[2],3); shape(c,'M58 66 L90 59 L102 84 L62 90Z','#73CCB0',glass[2],3); line(c,'M33 76 L61 63 L83 35 M75 51 L101 51',glass[2],3); },
      c=>{ line(c,'M53 29 Q49 12 64 12 Q79 12 75 29',glass[2],5); cut(c,'M54 26 L73 26 L98 48 L91 99 L101 107 L27 107 L38 98 L31 48Z',glass); shape(c,'M41 53 L87 53 L82 94 L46 94Z','#F6E7A5',glass[2],4); shape(c,'M64 60 Q48 83 64 88 Q81 83 64 60Z','#EDA45A'); line(c,'M37 47 L91 47 M39 98 L90 98',glass[2],4); }
    ],
    wood:[
      c=>{ cut(c,'M14 89 L40 66 L42 42 L53 37 L56 55 L87 26 L101 27 L105 40 L76 66 L96 64 L103 72 L95 80 L62 80 L32 103 L20 104Z',wood); line(c,'M23 95 L94 34 M63 72 L92 71',wood[1],4); },
      c=>{ cut(c,'M16 85 L84 23 L106 28 L114 46 L46 106 L25 104Z',wood); shape(c,'M19 85 L84 26 L104 31 L35 93Z',wood[1]); line(c,'M38 91 L92 42 M50 93 L77 68',wood[2],3); oval(c,95,56,4,3,wood[1]); },
      c=>{ cut(c,'M23 28 L104 22 L106 99 L25 105Z M39 42 L41 86 L89 83 L88 39Z',wood); line(c,'M29 34 L97 29 M31 95 L100 90 M31 42 L33 84',wood[1],4); oval(c,96,35,3,3,wood[2]); oval(c,34,94,3,3,wood[2]); },
      c=>{ cut(c,'M25 35 L94 32 L98 61 L114 73 L110 88 L99 88 L98 105 L90 105 L86 88 L40 88 L36 105 L27 105 L26 87 L17 87 L16 74 L26 61Z',wood); shape(c,'M27 63 L97 62 L110 74 L20 75Z',wood[1],wood[2]); line(c,'M30 46 L91 44 M28 56 L94 54 M22 79 L108 79',wood[2],3); },
      c=>{ cut(c,'M17 105 L20 52 Q24 22 64 20 Q104 22 108 52 L111 105 L96 105 L93 54 Q89 37 64 35 Q39 37 35 54 L32 105Z',wood); shape(c,'M18 41 L108 41 L117 50 L11 50Z',wood[1],wood[2]); line(c,'M24 64 L39 79 M23 81 L35 95 M104 64 L89 79 M105 81 L93 95 M60 26 L68 26',wood[2],3); }
    ],
    plant:[
      c=>{ cut(c,'M24 87 Q15 67 34 55 Q57 46 69 72 Q73 91 50 99 Q36 101 24 87Z',plant); cut(c,'M65 74 Q55 58 72 39 Q84 24 106 25 Q110 54 90 70 Q75 79 65 74Z',plant); line(c,'M31 84 Q47 84 56 66 M72 66 L97 37',plant[1],4); },
      c=>{ line(c,'M65 100 Q68 69 63 48',plant[2],6); leaf(c,65,71,1.03,true); leaf(c,65,58,1.10); shape(c,'M34 101 Q48 87 63 94 Q81 88 94 102 L89 107 L38 107Z',wood[2]); line(c,'M44 101 L57 99 M71 101 L84 100',wood[1],3); },
      c=>{ line(c,'M63 71 L63 35 M70 72 L81 48',plant[2],5); leaf(c,61,58,0.89,true); leaf(c,64,49,0.85); leaf(c,73,64,0.72); cut(c,'M33 68 L95 68 L86 103 Q64 113 42 102Z',['#C97054','#FFA37C','#733E36']); shape(c,'M32 67 L97 67 L96 78 L33 78Z','#FFA37C','#733E36'); line(c,'M48 85 L51 98 M57 87 L58 100',palette.paper,3); },
      c=>{ leaf(c,39,65,0.65,true); leaf(c,41,53,0.72); leaf(c,69,58,0.90,true); leaf(c,68,55,0.96); leaf(c,95,67,0.63); cut(c,'M14 66 L113 66 L103 103 L25 103Z',['#79A760','#C5D58C','#3F5737']); line(c,'M20 77 L108 77 M24 91 L106 91 M34 78 L37 102 M94 78 L91 102',plant[2],4); },
      c=>{ cut(c,'M53 20 L65 13 L76 20 L105 100 L96 106 L31 106 L23 100Z',['#E6C175','#F3DB8D',wood[2]]); line(c,'M37 81 L84 43 M44 56 L96 93 M32 92 L100 92 M52 42 L77 42',wood[2],3); line(c,'M49 102 Q81 76 56 52 Q52 42 64 31',plant[2],6); leaf(c,56,78,0.71,true); leaf(c,62,62,0.79); leaf(c,48,94,0.69); oval(c,82,38,6,6,palette.coral,plant[2],2); }
    ]
  };
  const supply = {
    glass:c=>{ cut(c,'M30 30 L98 30 L93 43 L105 56 L103 96 Q64 113 25 96 L23 56 L35 43Z',glass); shape(c,'M33 26 L96 26 L97 39 L32 39Z',glass[1],glass[2],4); shape(c,'M33 68 Q65 62 96 68 L96 86 Q65 94 33 86Z',palette.paper); shape(c,'M51 80 L59 71 L76 73 L80 84 L62 88Z',glass[0],glass[2],2); },
    wood:c=>{ cut(c,'M37 61 L62 25 L73 28 L49 64Z',wood); cut(c,'M61 64 L96 21 L106 29 L81 66Z',wood); cut(c,'M17 55 L111 55 L104 101 L24 101Z',wood); line(c,'M20 67 L108 67 M24 87 L104 87',wood[1],5); shape(c,'M52 74 L76 74 L76 83 L52 83Z',wood[2]); },
    plant:c=>{ cut(c,'M28 43 L49 38 L81 38 L102 44 L103 85 Q99 105 65 106 Q32 105 25 86Z',plant); shape(c,'M39 21 L88 21 L80 43 L47 44Z',plant[1],plant[2],4); shape(c,'M41 58 Q65 51 88 59 L88 88 Q65 96 41 88Z',palette.paper); leaf(c,55,84,0.57); line(c,'M44 43 L83 43',wood[2],5); }
  };

  const regions = ['porch','walk','terrace'];
  const sky = ['#F2DDB7','#DCE8D4','#F0C6A7'];
  const water = ['#87B9AE','#75AAA3','#719CA0'];
  const sand = ['#E4CEAA','#DEE0B9','#D8BC9E'];
  const ink = '#526862';
  const worn = '#A29179';
  function grass(c,x,y,k=1) {
    c.save(); c.translate(x,y); c.scale(k,k);
    line(c,'M-14 0 Q-13 -15 -24 -22 M0 0 Q-5 -21 5 -36 M8 0 Q14 -21 28 -25', '#748B67',5); c.restore();
  }
  function shore(c,idx) {
    c.fillStyle=sky[idx]; c.fillRect(0,0,960,540);
    oval(c,[770,198,762][idx],[98,93,101][idx],[38,32,58][idx],[38,32,58][idx],['#F8EDCB','#F5F0C9','#DB866D'][idx]);
    shape(c,'M0 194 Q90 116 205 165 T386 190 Q517 131 646 181 T960 161 L960 286 L0 287Z','#A9BBB0');
    shape(c,'M0 220 Q228 197 413 211 T960 195 L960 405 L0 410Z',water[idx]);
    for(let i=0;i<21;i++) {
      const x=(i*191+27)%910, y=228+(i*37)%107, a=14+(i*13)%65;
      line(c,`M${x} ${y} q${a/2} -3 ${a} 0` ,i%3===0?'#F7EDCF':'#C4DCD0',i%3===0?3:2);
    }
    shape(c,'M0 394 Q161 356 265 367 Q439 370 566 313 Q742 278 960 337 L960 540 L0 540Z',sand[idx],'#F6E7CC',6);
    shape(c,'M0 487 Q129 445 271 484 T580 486 Q743 512 960 438 L960 540 L0 540Z','#C1AB8788');
    for(let i=0;i<65;i++) {
      const x=(i*149+17)%955, y=399+(i*41)%135;
      line(c,`M${x} ${y} l${3+i%9} -2` , i%2?'#8F7D632E':'#FFF5D29C',2);
    }
    for(const [x,y,k] of [[25,458,1],[96,438,.8],[148,504,1.2],[856,456,1],[914,493,1.4],[932,367,.75],[51,527,1.4]]) grass(c,x,y,k);
  }
  function gate(c,fixed) {
    const post=fixed?'#F5E2B6':'#C5B79C', bar=fixed?'#367B72':worn;
    shape(c,'M236 420 L238 256 L277 240 L310 258 L310 405Z M630 401 L630 255 L665 236 L702 250 L706 419Z',post,ink,5);
    line(c,'M247 271 L299 266 M646 264 L691 259',fixed?'#A38B61':'#92816E',5);
    if(fixed) {
      shape(c,'M309 359 L310 290 Q470 213 631 289 L632 359 L472 374Z','#B5CFB7',bar,7);
      line(c,'M312 342 L471 354 L630 343 M471 252 L471 372',bar,7);
      for(let i=0;i<7;i++){ const x=329+i*47; line(c,`M${x} ${278+Math.abs(i-3)*4} l0 ${75+Math.min(i,6-i)*3}`,bar,5); }
      oval(c,455,328,6,6,'#F4CF7E',bar,2); oval(c,487,328,6,6,'#F4CF7E',bar,2);
    } else {
      line(c,'M307 314 L411 293 L439 332 M309 351 L411 359 M332 311 L332 353 M362 303 L358 354 M397 299 L390 357 M631 296 L552 327 L522 312 M631 347 L567 370 M606 307 L609 350 M570 320 L583 362',bar,8);
      line(c,'M260 315 l19 14 -8 20 M674 294 l-18 12 16 20',bar,4);
    }
  }
  function beds(c,fixed) {
    for(const x of [223,567]) {
      c.save(); c.translate(x,0);
      shape(c,'M0 432 L76 379 L220 386 L189 465 L29 481Z',fixed?'#A17C5D':'#B8A18A',ink,4);
      shape(c,'M5 435 L36 449 L192 435 L187 464 L29 483Z',fixed?'#E6B481':'#B29A77',ink,4);
      if(fixed) for(let i=0;i<4;i++) grass(c,42+i*41,437-(i%2)*12,.7);
      else line(c,'M22 431 l24 24 -12 24 M114 438 l17 8 -13 21',worn,6);
      c.restore();
    }
  }
  function trellis(c,fixed) {
    shape(c,'M326 194 L365 169 L594 167 L631 190 L631 349 L326 348Z','#A8C1A8');
    shape(c,'M326 348 L326 194 L365 169 L594 167 L631 190 L631 347 L614 349 L614 202 L589 186 L370 186 L342 205 L342 348Z',fixed?'#E2B785':'#A59379',ink,4);
    line(c,fixed?'M343 213 L612 213 M344 261 L612 261 M344 309 L611 309 M388 188 L388 346 M446 188 L446 345 M504 188 L504 345 M562 188 L562 345':'M343 213 L434 208 L464 240 M472 265 L611 262 M343 303 L403 321 M389 191 L379 244 M564 190 L562 346',fixed?'#866044':worn,7);
    if(fixed) {
      line(c,'M350 345 Q434 310 387 270 Q353 235 430 214 Q473 202 474 171 M602 344 Q541 313 584 269 Q607 240 551 218','#50744E',8);
      for(const [x,y,s,f] of [[376,332,.86,0],[405,293,.85,1],[382,249,.91,0],[429,211,.8,1],[470,187,.76,0],[592,323,.82,1],[580,275,.8,0],[565,229,.78,1]]) leaf(c,x,y,s,!!f);
    }
  }
  function deck(c,fixed) {
    shape(c,'M207 416 L376 323 L702 324 L840 445 L667 514 L315 503Z',fixed?'#E4BE96':'#B8A58A',ink,5);
    shape(c,'M207 416 L316 486 L667 496 L840 445 L832 464 L668 522 L312 509 L210 438Z',fixed?'#B3866B':'#A38A70',ink,4);
    if(fixed) {
      line(c,'M247 399 L787 405 M282 381 L756 379 M315 360 L734 359 M344 341 L717 340 M235 433 L828 438 M274 458 L780 468 M333 480 L717 489', '#A57B63',4);
      line(c,'M466 342 l-13 17 M574 360 l-6 19 M385 381 l-21 19 M630 406 l9 27 M485 439 l-3 22 M602 468 l6 18','#A57B63',4);
    } else line(c,'M287 383 L349 392 L332 415 L402 432 L390 477 M719 352 L691 385 L714 407 L674 428 L622 430 M557 379 L546 397 L511 404', '#827D70',6);
  }
  const base = [
    c=>{ shore(c,0); shape(c,'M317 540 L376 470 L430 403 L530 401 L588 461 L691 540Z','#D3BB95'); gate(c,false); },
    c=>{ shore(c,1); trellis(c,false); beds(c,false); oval(c,494,417,39,12,'#A0947D'); },
    c=>{ shore(c,2); shape(c,'M132 328 L145 266 L170 270 L163 345 M820 342 L821 267 L847 264 L859 360Z','#979785',ink,5); deck(c,false); }
  ];
  const repairs = [
    [c=>{ gate(c,true); },
     c=>{ shape(c,'M326 540 Q390 467 432 408 L527 406 Q557 471 686 540Z','#EADBBC','#B6A488',4); for(const [x,y,rx] of [[471,425,28],[489,453,39],[460,483,44],[525,515,64],[396,528,31]]) { oval(c,x,y,rx,10,'#F8E9C8','#9F9074',3); line(c,`M${x-9} ${y+4} l9 -8 12 8`,'#B39576',2); } },
     c=>{ line(c,'M272 196 L272 256 M665 185 L665 254',ink,9); shape(c,'M255 191 Q457 222 682 176 L656 250 Q469 288 281 239Z','#DF8F72','#8D5B4D',5); shape(c,'M306 201 Q338 207 361 209 L379 258 Q353 254 331 251Z M499 209 L563 201 L550 266 L495 268Z','#F5D7A2'); line(c,'M284 239 Q453 282 656 250','#8D5B4D',4); }],
    [c=>{ beds(c,true); },
     c=>{ trellis(c,true); },
     c=>{ shape(c,'M470 418 L476 380 L510 380 L517 418 L530 429 L456 429Z','#D5DBCE',ink,4); shape(c,'M432 370 L553 370 Q543 402 493 405 Q448 404 432 370Z','#A9C4B6',ink,5); oval(c,492,368,61,13,'#D6DFCD',ink,4); oval(c,492,368,48,7,'#6FA4A2'); line(c,'M474 369 q12 -5 28 0','#ECEDD0',3); }],
    [c=>{ deck(c,true); },
     c=>{ shape(c,'M377 333 L526 300 L592 325 L587 380 L578 410 L557 414 L550 390 L417 417 L409 442 L388 439 L387 420 L362 407 L362 387 L378 372Z','#B77D52','#684F42',5); shape(c,'M378 367 L553 333 L588 361 L407 398 L364 387Z','#E6B884','#684F42',4); line(c,'M385 342 L531 312 M385 354 L548 323 M369 396 L409 409 L585 371','#684F42',4); },
     c=>{ line(c,'M153 263 Q479 197 837 261','#605750',6); for(const [x,y] of [[213,253],[333,238],[458,232],[584,235],[709,245],[824,259]]) { oval(c,x,y+21,23,23,'#F9C87F59'); line(c,`M${x} ${y} v9`, '#605750',4); oval(c,x,y+17,10,12,'#FFE3A1','#966654',3); } }]
  ];

  const fx={
    select:(c)=>{ line(c,'M16 39 L16 20 L36 20 M92 20 L112 20 L112 39 M112 89 L112 108 L92 108 M36 108 L16 108 L16 89',palette.focus,6); },
    merge:(c,p)=>{ for(let i=0;i<8;i++){ const a=i*Math.PI/4, r=19+28*p; const x=64+Math.cos(a)*r, y=64+Math.sin(a)*r; oval(c,x,y,i%2?3:5,i%2?3:5,i%2?palette.sea:palette.coral); } line(c,'M44 66 L59 81 L84 51',palette.focus,6); },
    deliver:(c)=>{ shape(c,'M18 39 L110 39 L110 93 L18 93Z','#F8EACF',palette.sea,5); line(c,'M21 42 L64 70 L107 42',palette.sea,5); oval(c,90,92,20,20,'#F5CB81',palette.ink,4); line(c,'M80 92 L87 99 L101 84',palette.ink,4); },
    repair:(c)=>{ shape(c,'M64 14 L72 32 L92 34 L79 48 L82 68 L64 58 L46 68 L49 48 L36 34 L56 32Z','#F4BD76',palette.ink,4); line(c,'M32 87 L51 103 L96 73',palette.sea,9); }
  };
  const recipes = Object.create(null);
  const catalog = Object.create(null);
  function add(id,width,height,usage,recipe) {
    recipes[id]=recipe;
    catalog[id]=Object.freeze({id,width,height,usage});
  }
  for(const chain of Object.keys(items)) {
    items[chain].forEach((paint,i)=>add(`item.${chain}.${i+1}`,128,128,`${chain} L${i+1} 棋子及订单缩略图`,c=>{ shadow(c); paint(c); }));
    add(`supply.${chain}`,128,128,`${chain} 供给入口`,c=>{ shadow(c); supply[chain](c); });
  }
  regions.forEach((region,i)=>{
    add(`yard.${region}.base`,960,540,`${region} 海边庭院未修底图`,base[i]);
    repairs[i].forEach((paint,j)=>add(`yard.${region}.repair.${j+1}`,960,540,`${region} 第 ${j+1} 项修复透明层`,paint));
  });
  for(const name of Object.keys(fx)) add(`fx.${name}`,128,128,`${name} 操作反馈透明层`,fx[name]);

  // 未来授权素材只在此填入 ID 与本地相对路径映射；空映射就是原始程序化美术。
  const localOverrides = Object.freeze({});
  const replacements = new Map();
  const has = id=>Object.prototype.hasOwnProperty.call(catalog,id);
  function draw(c,id,x,y,w,h,phase=0) {
    if (!has(id) || ![x,y,w,h].every(Number.isFinite) || w<=0 || h<=0) return false;
    const {width,height}=catalog[id];
    const s=Math.min(w/width,h/height);
    c.save();
    try {
      c.translate(x+(w-width*s)/2,y+(h-height*s)/2); c.scale(s,s);
      c.lineJoin='round'; c.lineCap='round';
      if (replacements.has(id)) c.drawImage(replacements.get(id),0,0,width,height);
      else recipes[id](c,Number.isFinite(phase)?Math.max(0,Math.min(1,phase)):0);
    } finally { c.restore(); }
    return true;
  }
  function drawYard(c,region,completed,x,y,w,h) {
    if (!regions.includes(region) || !Number.isInteger(completed) || completed<0 || completed>3) return false;
    if (!draw(c,`yard.${region}.base`,x,y,w,h)) return false;
    for(let i=1;i<=completed;i++) draw(c,`yard.${region}.repair.${i}`,x,y,w,h);
    return true;
  }
  function loadOverrides(entries=localOverrides) {
    return Promise.all(Object.entries(entries).map(([id,path])=>new Promise(resolve=>{
      const finish=(ok,reason)=>resolve({id,ok,reason});
      if(!has(id) || typeof path!=='string' || !/^(?:\.\/)?assets\/(?:[\w-]+\/)*[\w-]+\.(?:png|webp)$/i.test(path)) return finish(false,'invalid-id-or-path');
      const image=new Image();
      image.onload=()=>{
        const {width,height}=catalog[id];
        if(image.naturalWidth!==width || image.naturalHeight!==height) return finish(false,'unexpected-dimensions');
        replacements.set(id,image); finish(true,'loaded');
      };
      image.onerror=()=>finish(false,'image-load-failed');
      image.src=path;
    })));
  }
  globalThis.TideglassArt=Object.freeze({catalog:Object.freeze(catalog),palette,draw,drawYard,loadOverrides});
})();
