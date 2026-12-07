// 只读检索 owner，不运行原代码；不输出网络体或标识值。
import fs from 'node:fs/promises';
const core=await fs.readFile('reference-inputs/g0/core.js','utf8');
for(const token of ['MIAD_NEXT','MIAD','postMessage("reward"','postMessage("next"','gameLoadingCompleted']){let start=0,count=0;while(count<6){const at=core.indexOf(token,start);if(at<0)break;console.log(token+' @'+at+' '+core.slice(Math.max(0,at-180),at+430));start=at+token.length;count++;}}
const game=await fs.readFile('reference-inputs/g0/__game-scripts.js','utf8');
for(const token of ['advanceLevel(', 'spawnLevel(', 'showMessage(', 'harvestInArea(']){console.log('调用计数 '+token+': '+game.split(token).length+'（分段数，不包含 prototype 赋值）');}
