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
