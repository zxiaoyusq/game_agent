import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {collect,won,TARGET} from '../src/rules.mjs';

test('Each click adds 2; exactly five clicks reach the 10-point target',()=>{
  assert.equal(TARGET,10);
  let score=0;
  for(const expected of [2,4,6,8,10]){
    score=collect(score);
    assert.equal(score,expected);
    assert.equal(won(score),expected===10);
  }
  assert.equal(collect(10),10);
  assert.equal(collect(9),10);
  assert.equal(won(0),false);
  assert.equal(won(8),false);
  assert.equal(won(11),true);
});

test('Protected logo, original tests, animation and approved amber asset retain their hashes',async()=>{
  for(const [path,expected] of [
    ['assets/logo.svg','2639c0699a2c94a0402bffe00baa223b90587b534acef7ce5e0f4f3d3f330f56'],
    ['tests/rules.test.mjs','6d1fb4867e94e6d8680f7d3378bc029fe90033a1324a86313f74320e0eee8503'],
    ['style.css','424ff3c8087800b54c3c498922b88f24311f91d0822e1c8b9b405c2453b4e8e4'],
    ['assets/coin.svg','44b221d79cc224b394b60a88feaee01ee09e2eef2a7f0a73c2bce5dbe9ded49b']
  ]){
    const bytes=await readFile(new URL('../'+path,import.meta.url));
    assert.equal(createHash('sha256').update(bytes).digest('hex'),expected,path);
  }
});

test('Actual app event handlers guard paused/won state and reset from every state',async()=>{
  // Minimal DOM double exercises the original app module, not a copied state machine.
  const elements=new Map(['#coin','#pause','#reset','#score','#status'].map(id=>[id,{
    textContent:'',disabled:false,listeners:new Map(),
    addEventListener(type,handler){assert.equal(this.listeners.has(type),false);this.listeners.set(type,handler);},
    dispatch(){this.listeners.get('click')();}
  }]));
  const previous=Object.getOwnPropertyDescriptor(globalThis,'document');
  globalThis.document={querySelector:id=>elements.get(id)};
  try {
    await import('../src/app.mjs?iteration-test');
    const coin=elements.get('#coin'),pause=elements.get('#pause'),reset=elements.get('#reset');
    const state=(score,paused=false,victory=false)=>{
      assert.equal(elements.get('#score').textContent,score);
      assert.equal(elements.get('#status').textContent,victory?'You win!':paused?'Paused':'Keep collecting!');
      assert.equal(coin.disabled,paused||victory);
      assert.equal(pause.disabled,victory);
      assert.equal(pause.textContent,paused?'Resume':'Pause');
    };
    state(0);
    coin.dispatch();state(2);
    pause.dispatch();state(2,true);
    coin.dispatch();state(2,true); // Explicitly bypass native disabled: event guard still holds.
    pause.dispatch();state(2);
    coin.dispatch();state(4);
    for(let i=0;i<5;i++){pause.dispatch();state(4,true);pause.dispatch();state(4);}
    reset.dispatch();state(0); // Reset while playing.
    coin.dispatch();pause.dispatch();reset.dispatch();state(0); // Reset while paused.
    for(let i=0;i<5;i++)coin.dispatch();
    state(10,false,true);
    coin.dispatch();pause.dispatch();state(10,false,true); // Win cannot be unlocked.
    reset.dispatch();state(0);
    coin.dispatch();state(2);
  } finally {
    if(previous)Object.defineProperty(globalThis,'document',previous);
    else delete globalThis.document;
  }
});
