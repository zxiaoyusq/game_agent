import {copyFile,readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {chromium} from '../.game-agent/browser/node_modules/playwright/index.mjs';
import {run} from './portrait-check.mjs';
await import('./pack.mjs');
const pack=JSON.parse(await readFile('evidence/package.json','utf8'));
for(const path of Object.keys(pack.play.files))assert.deepEqual(await readFile(`.game-agent/build/${path}`),await readFile(`evidence/extracted-play/${path}`),path);
const out='evidence/portrait-browser.json';
try{await run(chromium,{root:'.game-agent/build',archive:'evidence/extracted-play',out});}
finally{await copyFile(out,'evidence/import-browser.json');}
