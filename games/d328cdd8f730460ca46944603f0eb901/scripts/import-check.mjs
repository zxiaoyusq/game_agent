import {copyFile,readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {chromium} from '../.game-agent/browser/node_modules/playwright/index.mjs';
import {runV7} from './v7-browser.mjs';
await import('./pack.mjs');
const pack=JSON.parse(await readFile('evidence/package.json','utf8'));
for(const path of Object.keys(pack.play.files))assert.deepEqual(await readFile(`.game-agent/build/${path}`),await readFile(`evidence/extracted-play/${path}`),path);
try{await runV7(chromium,{root:'.game-agent/build',archive:'evidence/extracted-play',out:'evidence/v7-run.json'});}
finally{await copyFile('evidence/v7-run.json','evidence/import-browser.json');}
