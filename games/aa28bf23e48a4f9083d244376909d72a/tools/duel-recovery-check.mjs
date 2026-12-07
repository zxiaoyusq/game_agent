import {pathToFileURL} from 'node:url';
import {pontoonRecovery} from './pontoon-recovery.mjs';

export function duelRecoveryCheck(chromium,{root='evidence/extracted-play',out='evidence/duel-recovery',chain=false,expectedSourceDigest,duelGuards=false,duelPageLifecycle=false,diagnosticHoldMs=0,quarantineClick=false,timedDuel=false}={}){
 return pontoonRecovery(chromium,root,{out,...(!chain&&{modes:['duel'],desktopCheck:false}),expectedSourceDigest,duelGuards,duelPageLifecycle,diagnosticHoldMs,quarantineClick,timedDuel});
}

if(import.meta.url===pathToFileURL(process.argv[1]).href){
 const {chromium}=await import('../.game-agent/browser/node_modules/playwright/index.mjs');
 const [root,out,flags='',digest]=process.argv.slice(2),modes=new Set(flags.split(','));
 await duelRecoveryCheck(chromium,{root,out,chain:modes.has('chain'),timedDuel:modes.has('timed'),duelGuards:modes.has('guards'),duelPageLifecycle:modes.has('lifecycle'),quarantineClick:modes.has('quarantine'),diagnosticHoldMs:modes.has('hold80')?80:0,expectedSourceDigest:digest});
}
