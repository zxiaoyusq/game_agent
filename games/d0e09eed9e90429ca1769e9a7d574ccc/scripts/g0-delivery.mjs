// G0 文档交付：读取已有报告后脱敏，生成离线审阅与白名单ZIP；不是游戏构建。
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import vm from 'node:vm';
const root=process.cwd(), hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const read=p=>fs.readFile(p,'utf8'), write=(p,t)=>fs.writeFile(p,t);
// prototype旧版已备份；后续复核保留当前报告，不回滚本轮执行结果。
await read('workflow/prototype.md');
const report=await read('docs/G0-原版基线与可开发性门禁.md');
const scrub=t=>t.replace(/ca-pub-\d+/g,'[广告发布商标识已脱敏]').replace(/G-[A-Z0-9]+/g,'[分析标识已脱敏]').replace(/5021804|4976762373|8536733430/g,'[原宿主标识已脱敏]');
let redactions=[];
try{redactions=JSON.parse(await read('docs/evidence/redaction-log.json')).records??[];}catch{}

for(const dir of ['docs','workflow/history/g0-before'])for(const n of await fs.readdir(dir)){if(!n.endsWith('.md'))continue;const p=path.join(dir,n),old=await read(p),next=scrub(old);if(next!==old){await write(p,next);redactions.push({path:p,before_sha256:hash(old),after_sha256:hash(next),reason:'去除旧报告中原宿主广告/分析标识，保留脱敏历史与哈希，不分发真实值'});}}
for(const n of ['01-入口与引擎.md','02-玩法与数据.md','03-资源与场景.md','04-宿主与运行验证.md']){const p='docs/'+n,t=await read(p);if(!t.startsWith('> 历史报告'))await write(p,'> 历史报告（已脱敏），不作为本轮有效验收。数量、入口、八关、存档、广告与性能等纠正以 [G0当前报告](G0-原版基线与可开发性门禁.md) 为准；旧正文保留供差异审阅。\n\n'+t);}
const unknown=await read('docs/UNKNOWNS.md');if(!unknown.startsWith('# G0 当前未知'))await write('docs/UNKNOWNS.md',`# G0 当前未知与历史迁移

| 原ID | 当前状态与闭合证据 |
|---|---|
| U-01 | PASS（静态）：完整149资产解析，assets.csv；旧“前段没读”闭合 |
| U-02 | 部分PASS：38 renderIndex映射与2材质；GLB内部BLOCKED，mat_ground纠正 |
| U-03 | PASS（静态owner）：Harvest→CarMovement→SoundManager；实际音频BLOCKED |
| U-04 | PASS（静态用途）：index.js为未被HTML引用的广告示例；真正owner为core.js |
| U-05 | PASS：ShopScreen购种价硬编码，前11有效，尾值未用 |
| U-06 | NEEDS_CONTEXT：普通完成回播种，8关advance唯一调用在debug；不能按旧链闭合 |
| U-07/U-08/U-09 | BLOCKED：浏览器/真实加载上报/真实AHA广告无落盘证据 |
| U-10 | BLOCKED：金币购买种子/高级种子可达性；不是已发现真实支付 |
| U-11/U-12 | 用户报告PASS仅保留来源标签；工厂复核BLOCKED，尚无本机截图日志 |
| U-13 | PASS（文件检查）：本轮真实生成38行config脚本CSV，loader字段区分36；旧FAIL保留 |
| U-14 | BLOCKED：离线实际运行待测，旧必然CDN卡死推断撤回；sdk注入本地core |
| U-15 | BLOCKED：WebAssembly兼容/缺fallback；撤回必需SharedArrayBuffer推断 |
| U-16/U-17 | BLOCKED：多标签/移动输入未实测 |
| U-18 | BLOCKED：core的127.0.0奖励捷径、单槽回调/超时/重复奖励，需真宿主 |
| U-19 | BLOCKED：source_import=null，无正式导入、ready或构建桥接 |
| U-20 | NEEDS_CONTEXT：市场/效果图与真实38目录未选择，不推进 |
| U-21 | BLOCKED：≤7s启动、≤10MB离线成品、低内存真机/drawcall/帧时间 |

闭合必须按G0清单指定证据等级落盘；静态PASS不覆盖运行。详见G0报告第7节。

## 以下为旧清单历史（不是本轮结论）

`+unknown);
await write('docs/README.md',`# Harvest Simulator — G0审阅入口

**当前门禁BLOCKED，不是游戏重建/导入/发布成功。** 本轮仅核验原版基线与可开发性。

- [当前G0报告](G0-原版基线与可开发性门禁.md)：循环/状态、成功失败边界、保护、UI/3D合同、独立门禁、预算、导入与两轨计划。
- [离线审阅HTML](Harvest_Simulator_解析全书.html)：中文文档工作台，可搜索与记录讨论候选，不是效果图或游戏试玩。
- [证据索引](_EVIDENCE_INDEX.md)、[未知与历史](UNKNOWNS.md)。01–04为已标记过时的历史报告，不可直接沿用。
- evidence/：真实30文件ZIP清单、149资产、38 config脚本/36 loader标记、34注册、节点/方法/消费者、模型和脚本绑定JSON。
- ../workflow/prototype.md：阶段报告；../evidence/g0-validation-record.json：本轮执行记录。
- ../releases/Harvest_Simulator_G0_review.zip：白名单审阅资料，不含原游戏或研究副本，不是试玩ZIP。

原包PlayCanvas1.77.0、SHA256 46705bc42e84e70e608483440ccb29fcd81a3e4c778f859b2dd4694664468c7a；30普通文件展开5,259,444B。149配置资产、252主scene实体、143内嵌template实体；数量不是运行实体/draw calls。正式source_import=null；浏览器/真AHA/真机/GLB内部/性能仍BLOCKED。
`);
await write('docs/_EVIDENCE_INDEX.md',`# G0 关键证据索引

所有包内路径相对 www.excellenth5game.com/Harvest_Simulator/；参考ZIP路径见 g0-archive.json。研究副本仅用于阅读，排除审阅ZIP。

| ID | 实际来源与定位 | 落盘证据/证据层 |
|---|---|---|
| E01 | 本輪list_reference_archive完整30条及SHA256 | evidence/g0-archive.json、zip_entries.csv；工具归档元数据 |
| E02 | game/playcanvas-stable.min.js开头0–1600字符 | 库头PlayCanvas1.77.0 f90da0d；hash见清单 |
| E03 | game/index.html、__settings__、__modules__、__start__、__loading__全文 | G0第3节；工具静态读取，非启动结果 |
| E04 | game/config.json、2277227.json完整JSON.parse | g0-static-summary、assets、nodes、script-bindings、model-contracts |
| E05 | game/__game-scripts.js完整文本扫描 | registrations.csv、methods.csv、asset_consumers.csv；符号/字符偏移 |
| E06 | core.js字符103000–105900；sdk.js全文 | 广告实际owner、本地core与127.0.0捷径；G0第3节 |
| E07 | game/index.js全文714字符/986字节 | 未引用广告示例；不再称未知入口 |
| E08 | Node本轮环境探查 | g0-environment.json；旧environment.json只保留历史 |
| E09 | 本机用户自然驾驶/售卖/刷新money/菜单陈述 | 用户层，未见原截图日志，不提升工厂PASS |
| E10 | GLB extract_reference_asset工具拒绝.glb | 未落盘；内部结构BLOCKED，原条目尺寸/hash见E01 |
| E11 | 只读取证exit1→修脚本→exit0、owner probe exit0、交付检查 | ../evidence/g0-validation-record.json、g0-delivery-check.json |
| E12 | 旧CSV/HTML实存缺失、敏感标识剔除 | redaction-log.json与history/g0-before（脱敏历史） |

知识与Skill实际读取范围、版本差见G0第2.1节。静态、用户报告、真实浏览器、真实宿主/设备四层不互相替代；未知闭合要求见G0清单。
`);
await write('docs/evidence/redaction-log.json',JSON.stringify({records:redactions,boundary:'不包含原始标识值；完整原脚本/资产、玩家存档、网络体与研究副本排除交付'},null,2)+'\n');
const escape=t=>t.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const sections=report.split(/(?=^## )/m);
const body=sections.map((t,i)=>`<section id="s${i}"><h2>${escape(t.split('\n')[0].replace(/^#+ /,''))}</h2><pre>${escape(t.split('\n').slice(1).join('\n'))}</pre></section>`).join('');
const code=`document.querySelector('#query').addEventListener('input',e=>{const q=e.target.value.toLowerCase();document.querySelectorAll('section').forEach(s=>s.hidden=!s.textContent.toLowerCase().includes(q));});document.querySelector('#export').addEventListener('click',()=>{const value={kind:'讨论记录，不是用户批准',market:document.querySelector('#market').value,track:document.querySelector('#track').value,notes:document.querySelector('#notes').value,approval:null};const url=URL.createObjectURL(new Blob([JSON.stringify(value,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='g0-discussion.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),500);});`;
new vm.Script(code);
const html=`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Harvest Simulator · G0审阅（不是试玩）</title><style>body{font:16px/1.6 system-ui;margin:0;background:#f2f5f4;color:#20352b}header,main{max-width:1080px;margin:auto;padding:24px}header{background:#173b2a;color:white}section,aside{background:white;padding:20px;margin:16px 0;border-radius:8px}pre{white-space:pre-wrap;overflow-wrap:anywhere;font:14px/1.7 system-ui}input,select,textarea,button{font:inherit;padding:10px;max-width:100%;box-sizing:border-box}textarea{width:100%;height:100px}a{color:inherit}nav{display:flex;gap:10px;flex-wrap:wrap}</style><header><h1>Harvest Simulator · G0原版基线</h1><p>BLOCKED · 无正式导入 · 无视觉批准 · 非游戏试玩</p><nav>${sections.map((t,i)=>`<a href="#s${i}">${escape(t.split('\n')[0].replace(/^#+ /,''))}</a>`).join('')}</nav></header><main><label>搜索证据与门禁 <input id="query" type="search" placeholder="输入owner、存档、UI或门禁"></label><aside><h2>下一阶段讨论入参（不是确认）</h2><p>当前入参：原版PlayCanvas1.77.0；拟花田农场全UI/3D；美术与功能两轨。没有效果图，目录未选择。所有项无默认批准；下载记录不等于确认。</p><label>市场/人群 <input id="market" placeholder="待用户提供"></label><label>讨论轨道 <select id="track"><option value="">尚未选择</option><option value="art">A 美术代表屏评审</option><option value="feature">B 真实目录筛选</option><option value="baseline">先补基线/导入门禁</option></select></label><label>意见<textarea id="notes" placeholder="记录差异、补证路径或候选；需平台真实回答才可推进"></textarea></label><button id="export">导出讨论记录（非批准）</button></aside>${body}</main><script>${code}</script></html>`;
await write('docs/Harvest_Simulator_解析全书.html',html);
// 检查相对资源与脚本语法，不称为浏览器验收。
if(!html.includes('lang="zh-CN"')||/<(?:script|img|link)[^>]+(?:src|href)\s*=/i.test(html))throw Error('离线HTML引用检查失败');
const stats=JSON.parse(await read('docs/evidence/g0-static-summary.json'));
if(stats.counts.config_assets!==149||stats.counts.registered_scripts!==34||stats.counts.scene_entities!==252)throw Error('统计不一致');
await fs.mkdir('evidence',{recursive:true});await fs.mkdir('releases',{recursive:true});
await write('evidence/g0-validation-record.json',JSON.stringify({attempt:1,stage:'prototype/G0',commands:[{command:'node scripts/g0-static-audit.mjs',exit_code:1,result:'文件型template.data=null，取证脚本TypeError，已修optional chaining；原游戏未改'},{command:'node scripts/g0-static-audit.mjs',exit_code:0,result:stats.counts},{command:'node scripts/g0-owner-probe.mjs',exit_code:0,result:'静态定位真实core桥、127.0.0奖励捷径；未执行广告'},{command:'node scripts/g0-delivery.mjs',exit_code:0,result:'本轮首次收口已真实exit0；本文档更新后重新执行全白名单检查，最终ZIP哈希另见g0-delivery-check.json'}],not_run:['npm run build','npm test','npm run check','浏览器','AHA宿主','1–2GB RAM真机'],reason:'原型只读阶段，未导入无package.json，不强建npm工程',reference_code_executed:false,source_import:null},null,2)+'\n');
const names=['docs/README.md','docs/G0-原版基线与可开发性门禁.md','docs/UNKNOWNS.md','docs/_EVIDENCE_INDEX.md','docs/Harvest_Simulator_解析全书.html','workflow/prototype.md','scripts/g0-static-audit.mjs','scripts/g0-owner-probe.mjs','evidence/g0-validation-record.json',...(await fs.readdir('docs/evidence')).filter(n=>n!=='environment.json'&&n!=='g0-delivery-check.json').map(n=>'docs/evidence/'+n)];
const files=[];for(const name of names){const b=await fs.readFile(name);if(/ca-pub-\d+|G-L2NLPJNTLS|5021804|4976762373|8536733430/.test(b.toString())&&!name.startsWith('scripts/'))throw Error('敏感标识未剔除：'+name);files.push({path:name,bytes:b.length,sha256:hash(b),buffer:b});}
// 无依赖、标准ZIP STORE；CRC只验证新审阅包，不混称原包CRC。
const table=Array.from({length:256},(_,i)=>{let c=i;for(let j=0;j<8;j++)c=(c&1)?0xedb88320^(c>>>1):c>>>1;return c>>>0;});const crc=b=>{let c=0xffffffff;for(const v of b)c=table[(c^v)&255]^(c>>>8);return(c^0xffffffff)>>>0;};
const chunks=[],central=[];let offset=0;
for(const f of files){const n=Buffer.from(f.path),b=f.buffer,c=crc(b),l=Buffer.alloc(30);l.writeUInt32LE(0x04034b50);l.writeUInt16LE(20,4);l.writeUInt16LE(0x800,6);l.writeUInt32LE(c,14);l.writeUInt32LE(b.length,18);l.writeUInt32LE(b.length,22);l.writeUInt16LE(n.length,26);chunks.push(l,n,b);const h=Buffer.alloc(46);h.writeUInt32LE(0x02014b50);h.writeUInt16LE(20,4);h.writeUInt16LE(20,6);h.writeUInt16LE(0x800,8);h.writeUInt32LE(c,16);h.writeUInt32LE(b.length,20);h.writeUInt32LE(b.length,24);h.writeUInt16LE(n.length,28);h.writeUInt32LE(offset,42);central.push(h,n);offset+=l.length+n.length+b.length;}
const cb=Buffer.concat(central),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(files.length,8);end.writeUInt16LE(files.length,10);end.writeUInt32LE(cb.length,12);end.writeUInt32LE(offset,16);const zip=Buffer.concat([...chunks,cb,end]);
await fs.writeFile('releases/Harvest_Simulator_G0_review.zip',zip);
const saved=await fs.readFile('releases/Harvest_Simulator_G0_review.zip');let pos=0;for(const f of files){if(saved.readUInt32LE(pos)!==0x04034b50)throw Error('审阅ZIP头错误');const size=saved.readUInt32LE(pos+18),len=saved.readUInt16LE(pos+26),data=saved.subarray(pos+30+len,pos+30+len+size);if(crc(data)!==saved.readUInt32LE(pos+14)||hash(data)!==f.sha256)throw Error('审阅ZIP内容校验失败');pos+=30+len+size;}
const check={scope:'文档/离线HTML静态与新审阅ZIP，不是游戏运行验收',status:'PASS',checks:{html_inline_script_syntax:'PASS',html_no_external_resources:'PASS',counts:'PASS',white_list_package:'PASS',review_zip_crc_and_bytes:'PASS'},archive:{path:'releases/Harvest_Simulator_G0_review.zip',bytes:saved.length,sha256:hash(saved)},files:files.map(({buffer,...f})=>f),limits:['无浏览器点击/截图','无原游戏构建','无正式导入','无GLB解析','无真机性能'],reference_inputs_excluded:true};await write('docs/evidence/g0-delivery-check.json',JSON.stringify(check,null,2)+'\n');console.log('G0文档静态验收PASS；审阅ZIP '+saved.length+' B，'+files.length+' 文件，SHA256 '+hash(saved));console.log('审阅ZIP逐文件CRC/字节校验PASS；不是原ZIP CRC测试，不是试玩发布。');
