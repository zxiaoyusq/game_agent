import {W,H,C,center,clear} from './rules.js';

// Delta Docks: a cross-connected pump court, split southern approach and stepped berths.
// Half-unit grid, rectangle coordinates are [west, north, east, south].
const rects=rows=>Object.freeze(rows.map(Object.freeze));
export const WATER=rects([
  [0,0,1.5,1.5],[4.5,0,5.5,1],[8.5,0,10,1.5],
  [0,5.5,.5,8],[9.5,6,10,8.5],
  [0,10.5,1.5,14],[8.5,10.5,10,14],[1.5,12.5,3,14],[7,12.5,8.5,14],
]);
export const COVER=rects([
  [2,3.5,3.5,4.5],[6.5,3.5,8,4.5],[4,5.5,6,6.5],
  [2,7.5,3,9.5],[7,8,8,9.5],[4,9.5,6,11.5],
]);
export const TRIO_WALLS=Object.freeze([...WATER,...COVER]);
export const inside=(x,z,rects)=>rects.some(([a,b,c,d])=>x>=a&&x<c&&z>=b&&z<d);
export const onDeck=(x,z)=>x>=0&&z>=0&&x<W*C&&z<H*C&&!inside(x,z,WATER);
export const canTravel=(x,z)=>clear(x,z,.2,TRIO_WALLS);
export const TERRAIN=Object.freeze(Array.from({length:W*H},(_,i)=>inside(...center(i),TRIO_WALLS)?-1:0));
export const BERTHS=rects([[9,25],[5,4],[14,4]]);
export const DOCK_SPAWNS=rects(BERTHS.map(([x,z])=>[(x+.5)*C,(z+.5)*C]));
export const PUMP=[5,7.25];
export const ROUTES=Object.freeze({
  west:rects([[3.25,12.25],[3.25,10.25],[3.6,8.5],[3.6,7.1],[4.6,7.1]]),
  east:rects([[6.75,12.25],[7.55,10.25],[8.65,9.92],[8.65,7.2],[6.35,7.2]]),
});
export const PATROL=rects([[1.25,7.25],[4.75,4.75],[8.75,7.25],[6.25,10.75],[3.75,3.25],[6.25,3.25],[3.25,11.25],[6.75,11.25]]);

// Coalesce horizontal deck spans into rectangular render pieces, sharing the collision outline.
export function deckSlabs(){
  const out=[];let last=new Map();
  for(let row=0;row<H;row++){
    const next=new Map();let col=0;
    while(col<W){
      if(!onDeck((col+.5)*C,(row+.5)*C)){col++;continue;}
      const start=col++;
      while(col<W&&onDeck((col+.5)*C,(row+.5)*C))col++;
      const key=`${start}:${col}`,slab=last.get(key)??[start*C,row*C,col*C,row*C];
      if(!last.has(key))out.push(slab);
      slab[3]=(row+1)*C;next.set(key,slab);
    }
    last=next;
  }
  return out;
}
// Connected longitudinal section at the player's X; ignore detached deck beyond a notch.
export function deckDepth(x,z){
  const col=Math.max(0,Math.min(W-1,Math.floor(x/C))),row=Math.floor(z/C),cx=(col+.5)*C;
  let lo=row,hi=row;
  while(lo>0&&onDeck(cx,(lo-.5)*C))lo--;
  while(hi<H-1&&onDeck(cx,(hi+1.5)*C))hi++;
  return [lo*C,(hi+1)*C];
}
