// Independent test-stage acceptance; upstream source and tests are unchanged.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';

const read=path=>readFile(new URL('../'+path,import.meta.url),'utf8');
test('Amber SVG is exactly the original geometry with only the three approved color substitutions',async()=>{
  const original=await read('workflow/art-original-coin.svg');
  assert.equal(createHash('sha256').update(original).digest('hex'),'81c87fc1f5318926ce7e683e88d12e111bb0bb7d129d58526f07f2953b946c4b');
  const expected=original.replace('#f7cc58','#f59e0b').replace('#bf8b25','#b45309').replace('#90661e','#78350f');
  assert.equal(await read('assets/coin.svg'),expected);
});

test('Every action sequence through length seven preserves score, pause, win and reset invariants',async()=>{
  const elements=new Map(['#coin','#pause','#reset','#score','#status'].map(id=>[id,{
    textContent:'',disabled:false,handler:null,
    addEventListener(type,handler){assert.equal(type,'click');assert.equal(this.handler,null);this.handler=handler;}
  }]));
  const previous=Object.getOwnPropertyDescriptor(globalThis,'document');
  globalThis.document={querySelector:id=>elements.get(id)};
  let checked=0;
  try {
    await import('../src/app.mjs?independent-acceptance');
    const assertState=(score,paused,trace)=>{
      const victory=score===10;
      assert.equal(elements.get('#score').textContent,score,trace);
      assert.equal(elements.get('#status').textContent,victory?'You win!':paused?'Paused':'Keep collecting!',trace);
      assert.equal(elements.get('#coin').disabled,paused||victory,trace);
      assert.equal(elements.get('#pause').disabled,victory,trace);
      assert.equal(elements.get('#pause').textContent,paused?'Resume':'Pause',trace);
      assert.ok(score>=0&&score<=10&&score%2===0,trace);
    };
    const run=sequence=>{
      elements.get('#reset').handler();
      let score=0,paused=false;
      assertState(score,paused,'initial');
      for(const [index,action] of sequence.entries()){
        // Invoke actual handlers even when disabled to test their defensive guards.
        elements.get(action).handler();
        if(action==='#reset'){score=0;paused=false;}
        else if(action==='#pause'&&score<10)paused=!paused;
        else if(action==='#coin'&&!paused&&score<10)score+=2;
        assertState(score,paused,sequence.slice(0,index+1).join(' → '));
      }
      checked++;
    };
    const enumerate=sequence=>{
      run(sequence);
      if(sequence.length<7)for(const action of ['#coin','#pause','#reset'])enumerate([...sequence,action]);
    };
    enumerate([]);
    assert.equal(checked,3280);
  } finally {
    if(previous)Object.defineProperty(globalThis,'document',previous);
    else delete globalThis.document;
  }
});
