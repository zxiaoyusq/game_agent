import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {chromium} from '../.game-agent/browser/node_modules/playwright/index.mjs';
import {runBattle} from './battle-browser.mjs';
await import('./pack.mjs');
const pack=JSON.parse(await readFile('evidence/package.json','utf8'));
for(const path of Object.keys(pack.play.files))assert.deepEqual(await readFile(`.game-agent/build/${path}`),await readFile(`evidence/extracted-play/${path}`),path);
await runBattle(chromium,{root:'.game-agent/build',short:true});
