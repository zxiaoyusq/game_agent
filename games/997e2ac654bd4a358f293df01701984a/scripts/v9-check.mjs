import {existsSync} from 'node:fs';
import {runV9} from './v9-browser.mjs';
const phase=process.argv[2]??'short';
if(!['short','route','normal','duel','full','all'].includes(phase))throw new Error(`Unknown V9 phase: ${phase}`);
const path='../.game-agent/browser/node_modules/playwright/index.mjs';
const {chromium}=await import(existsSync(new URL(path,import.meta.url))?path:'playwright');
const root=process.env.PREVIEW_ROOT??(existsSync('.game-agent/build/index.html')?'.game-agent/build':'dist');
const archive=existsSync('evidence/extracted-play/index.html')?'evidence/extracted-play':root;
await runV9(chromium,{root,archive,phase,out:`evidence/v9-${phase}.json`});