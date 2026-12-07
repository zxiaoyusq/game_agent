import {chromium} from '../.game-agent/browser/node_modules/playwright/index.mjs';
import {runR2} from './r2-browser.mjs';
import {exchangeBrowser} from './exchange-browser.mjs';
import {playChain} from './r4-chain.mjs';
import {duel} from './r4-duel.mjs';

const root='evidence/extracted-play';
const r2=(name,viewport,options={})=>runR2(chromium,{root,out:`evidence/r4-${name}`,viewports:[viewport],...options});
const suites={
  short:()=>r2('short',[960,540],{afterVictory:args=>playChain(args,false)}),
  tutorial360:()=>r2('tutorial360',[360,640]),
  exchange:()=>exchangeBrowser(chromium,{root}),
  legacy:()=>r2('legacy',[390,844],{legacy:true}),
  long:()=>r2('long',[390,844],{afterVictory:args=>playChain(args,true)}),
  duel:()=>duel(chromium,root)
};
const name=process.argv[2];if(!Object.hasOwn(suites,name))throw Error(`Unknown R4 suite: ${name}`);
await suites[name]();
