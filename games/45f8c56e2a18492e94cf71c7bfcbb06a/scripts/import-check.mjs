import {chromium} from '../.game-agent/browser/node_modules/playwright/index.mjs';
import {runMaritimeCheck} from '../tools/maritime-check.mjs';
await runMaritimeCheck(chromium);
