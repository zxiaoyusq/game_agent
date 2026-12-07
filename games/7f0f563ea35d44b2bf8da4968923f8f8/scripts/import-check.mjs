import {chromium} from '../.game-agent/browser/node_modules/playwright/index.mjs';
import {runCandidate} from '../tools/pontoon-candidate.mjs';
await runCandidate(chromium);
