import {copyFile,readFile,constants} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {chromium} from '../.game-agent/browser/node_modules/playwright/index.mjs';
await import('./pack.mjs');
const pack=JSON.parse(await readFile('evidence/package.json','utf8'));
for(const path of Object.keys(pack.play.files))assert.deepEqual(await readFile(`.game-agent/build/${path}`),await readFile(`evidence/extracted-play/${path}`),path);
const {runV8}=await import('./v8-browser.mjs');
const short='evidence/v8-short.json';
try{await copyFile(short,'evidence/v8-first-short-failure.json',constants.COPYFILE_EXCL);}
catch(e){if(e.code!=='ENOENT'&&e.code!=='EEXIST')throw e;}
try{await runV8(chromium,{root:'.game-agent/build',archive:'evidence/extracted-play',out:short,phase:'short'});}
finally{await copyFile(short,'evidence/import-browser.json');}
