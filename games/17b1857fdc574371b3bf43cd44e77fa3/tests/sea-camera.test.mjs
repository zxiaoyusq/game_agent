import test from 'node:test';
import assert from 'node:assert/strict';
import {deckFocus,trackDeck} from '../src/sea-camera.js';

test('Breakwater lead follows aim along a lane and stays inboard at the rail',()=>{
 const u={x:4.25,z:14.25,aim:Math.PI};
 assert(deckFocus(u)[1]<u.z-3);
 assert(deckFocus({...u,aim:0})[1]>u.z-1);
 assert(deckFocus({x:.84,z:14.25,aim:-Math.PI/2})[0]>.84);
});
test('camera eases toward movement, freezes with zero delta and snaps on berth transfer',()=>{
 const camera={position:{set(){}},lookAt(){},updateMatrixWorld(){},updateProjectionMatrix(){}};
 const u={x:4.25,z:14.25,aim:Math.PI},world={units:[u]},follow={x:0,z:0,px:0,pz:0};
 const frame=(dt,reset=false)=>trackDeck(camera,world,dt,360,640,follow,reset);
 frame(0,true);assert.deepEqual([follow.x,follow.z],deckFocus(u));assert(camera.right-camera.left<9);
 const x=follow.x;u.x+=1;frame(0);assert.equal(follow.x,x);frame(1/60);assert(follow.x>x&&follow.x<deckFocus(u)[0]);
 u.z=4;frame(1/60);assert.deepEqual([follow.x,follow.z],deckFocus(u));
});

for(const [w,h] of [[390,844],[360,640]])test(`${w}x${h}: the encounter survives waiting and release, then hands off on trough work`,()=>{
 const camera={isPerspectiveCamera:true,position:{set(x,y,z){this.xyz=[x,y,z];}},lookAt(...p){this.target=p;},setViewOffset(){},updateMatrixWorld(){},updateProjectionMatrix(){}};
 const u={x:6,z:13.64,shot:0},v={x:5.64,z:10.65},follow={x:0,z:0};
 const world={training:true,advanced:{},hood:[5.35,8.25,6.65,9.45],units:[u,v],stage:'move',tick:0,checkpoints:{}};
 const render=(dt=1/30,reset=false)=>trackDeck(camera,world,dt,w,h,follow,reset);
 const pose=()=>[...camera.position.xyz,camera.fov,...camera.target];
 const initial=[w,h];render(0,true);const open=pose();
 world.stage='combat';world.checkpoints.hit={tick:91};world.tick=91;render();
 u.firing=true;world.tick=188;render();assert.equal(follow.close,1);assert.deepEqual(pose(),open);
 u.firing=false;world.tick+=17;render();assert.deepEqual(pose(),open);
 u.x=8.4;render();assert(follow.room>0);assert.equal(camera.target[0],camera.position.xyz[0]);
 u.x=6;world.stage='dive';v.out=300;world.checkpoints.defeat={tick:world.tick};render();assert.equal(follow.close,1);
 world.tick+=50;render();assert.equal(follow.close,1);
 u.moving=true;u.z-=.1;render(0);assert.equal(follow.close,1);
 render();assert(follow.close<1&&follow.close>.8&&follow.guide>0);
 u.moving=false;for(let n=0;n<30;n++)render();assert(follow.close<.01&&follow.guide>.99);
 world.stage='calibrate';render();assert(follow.guide>0&&follow.guide<1);
 assert.equal(camera.aspect,initial[0]/initial[1]);
});
