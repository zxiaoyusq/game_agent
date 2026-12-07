import {copyFile,readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {chromium} from '../.game-agent/browser/node_modules/playwright/index.mjs';
await import('./pack.mjs');
const pack=JSON.parse(await readFile('evidence/package.json','utf8'));
for(const path of Object.keys(pack.play.files))assert.deepEqual(await readFile(`.game-agent/build/${path}`),await readFile(`evidence/extracted-play/${path}`),path);
const {runV9}=await import('./v9-browser.mjs');
const short='evidence/v9-short.json';
const root='.game-agent/build',archive='evidence/extracted-play';
const failures=[];
try{const {runOpening}=await import('../tools/opening-browser.mjs');await runOpening(chromium,{root:archive});}
catch(error){failures.push(error);console.error(error);}
try{const {runSea}=await import('../tools/sea-recheck.mjs');await runSea(chromium,{root:archive});}
catch(error){failures.push(error);}
try{await runV9(chromium,{root,archive,out:short,phase:'short'});}
catch(error){failures.push(error);}
finally{await copyFile(short,'evidence/import-browser.json');}
try{await runV9(chromium,{root,archive,out:'evidence/v9-full.json',phase:'full'});}
catch(error){failures.push(error);}
if(failures.length)throw new AggregateError(failures,'Chroma Current Chromium regression failed');
