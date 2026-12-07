import {chromium} from '../.game-agent/browser/node_modules/playwright/index.mjs';
import {runR1} from '../tools/r1-browser.mjs';
import {runCandidate} from '../tools/pontoon-candidate.mjs';
await import('./pack.mjs');
await runR1(chromium,{root:'evidence/extracted-play'});
await runCandidate(chromium);
