// 原有回归必须继续保留：到达目标、停止累计、获胜判断。
import test from 'node:test';
import assert from 'node:assert/strict';
import {collect,won,TARGET} from '../src/rules.mjs';
test('达到目标时获胜并封顶',()=>{let score=0;for(let i=0;i<TARGET;i++)score=collect(score);assert.equal(score,TARGET);assert.equal(won(score),true);assert.equal(collect(score),TARGET);});
test('初始状态未获胜',()=>{assert.equal(won(0),false);});
