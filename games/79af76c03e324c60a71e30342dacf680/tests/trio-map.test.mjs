import {test} from 'node:test';
import assert from 'node:assert/strict';
import {C,W,H,center,index,blocked,targets,contact} from '../src/rules.js';
import {BERTHS,COVER,WATER,TRIO_WALLS,TERRAIN,PATROL,ROUTES,DOCK_SPAWNS,deckSlabs,inside,onDeck,canTravel} from '../src/trio-map.js';
import {createTrio,TRIO_TOTAL} from '../src/trio.js';
import {trioCamera} from '../src/trio-camera.js';

test('deck geometry, collision clearance, scoring mask and bot stops agree on every cell',()=>{
  const slabs=deckSlabs();let water=0,cover=0;
  for(let i=0;i<W*H;i++){
    const p=center(i),wet=inside(...p,WATER),solid=inside(...p,COVER);
    assert(!(wet&&solid));water+=+wet;cover+=+solid;
    assert.equal(inside(...p,slabs),!wet);assert.equal(onDeck(...p),!wet);
    assert.equal(canTravel(...p),!wet&&!solid);assert.equal(TERRAIN[i],wet||solid?-1:0);
  }
  assert(water>50&&cover>24);assert.equal(TRIO_TOTAL,W*H-water-cover);
  assert(PATROL.every(p=>canTravel(...p)));
  const seen=new Set([index(...DOCK_SPAWNS[0])]),queue=[...seen];
  for(let k=0;k<queue.length;k++){
    const [x,z]=center(queue[k]);
    for(const [dx,dz] of [[-C,0],[C,0],[0,-C],[0,C]]){
      const j=index(x+dx,z+dz);if(seen.has(j)||!canTravel(x+dx,z+dz)||!canTravel(x+dx/2,z+dz/2))continue;
      seen.add(j);queue.push(j);
    }
  }
  assert.equal(seen.size,TRIO_TOTAL,'disconnected scorable tiles');
});

test('three sheltered berths, strategic splitter and two legal approaches',()=>{
  const s=createTrio(1);
  for(const [team,[col,row]] of BERTHS.entries()){
    const [x,z]=DOCK_SPAWNS[team];assert(blocked(x,z,0,team?2.99:-2.99,COVER));
    for(let dx=-1;dx<=1;dx++)for(let dz=-1;dz<=1;dz++){
      assert.equal(s.cells[(row+dz)*W+col+dx],team+1);
      assert(canTravel((col+dx+.5)*C,(row+dz+.5)*C));
    }
  }
  assert(!canTravel(4.75,10.5)&&!canTravel(1,11.5));
  for(const path of Object.values(ROUTES)){
    const pts=[DOCK_SPAWNS[0],...path];
    for(let k=1;k<pts.length;k++)for(let n=0;n<=100;n++){
      const [a,b]=pts[k-1],[c,d]=pts[k];assert(canTravel(a+(c-a)*n/100,b+(d-b)*n/100),`invalid leg ${pts[k-1]} → ${pts[k]}`);
    }
  }
  assert.equal(contact({x:4.75,z:12.35},{x:4.75,z:9.4},0,-1,TRIO_WALLS),null);
  assert(targets(s.cells,8.1,7.25,1,0,TRIO_WALLS).every(i=>s.cells[i]>=0&&center(i)[0]<9.5));
});

test('near-berth camera holds the lower centre ray to a small world-space border',()=>{
  for(const fov of [48,53,57,59]){
    const p=trioCamera(4.75,13.75,fov),pitch=Math.atan2(p.height,p.back+p.lead);
    const fy=Math.tan(fov*Math.PI/360),dz=p.z+p.back-14;
    const railY=(-p.height*Math.cos(pitch)+dz*Math.sin(pitch))/(fy*(p.height*Math.sin(pitch)+dz*Math.cos(pitch)));
    assert(railY<=-.87&&railY>=-.90);assert(p.z<13.75);
    const spawn=trioCamera(4.75,12.75,fov);
    assert(p.height>spawn.height);
    for(let z=11;z<13.8;z+=.02){
      const a=trioCamera(3.01,z,fov),b=trioCamera(2.99,z,fov);
      assert.equal(a.z,b.z);assert(Math.abs(a.x-b.x)<.03);
    }
  }
});
