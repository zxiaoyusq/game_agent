import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
const records=[
['zip','原ZIP/宿主下载','无宿主owner；archive清单','宿主ZIP缓存','MD5/CRC/续传未知','未确认','NEEDS_CONTEXT'],
['unpack','宿主解包/URL映射/WebView','无APK/设备日志','目录/进程/renderer','策略未知','未确认','NEEDS_CONTEXT'],
['shell','外壳导航','index.html:118–122,204–210','HTTP/页面','广告script失败或load延迟；src先于gameInit','无可见timeout','静态确认'],
['iframe','game.html与CSS占位','game.html:5,20,63–76','HTTP/图片','普通script解析阻塞','无可见统一重试','静态确认'],
['poki','Poki stub/core init','poki-sdk.js:1；core178700–186000','initializingPromise/HTTP','stub无onerror；core删改空函数，settle未测','boot捕获异步拒绝，不兜pending','静态确认'],
['boot','动态脚本插入','boot.js:4–10,50–51','HTTP/JS编译','任一脚本失败可缺entry','无onerror/timeout','静态确认'],
['webpack','chunk0入口栅栏','F main-entry.txt pending[0x131,0x0]','webpack模块/chunk状态','缺chunk0不执行entry','无恢复证明','静态确认'],
['platform','Device能力/GPU init','D1146200–1158000','gpuData/本次benchmark Promise/HTTP','GPU fetch reject fallback；pending可阻塞','无可见timeout','静态确认'],
['manifest','主题manifest合并','F _0x3079eb；原index≈133641','完成标志/HTTP','catch空可保留基础manifest','无有效重试证明','静态确认'],
['r1','preload/font','F _0x10a55a.loadProgressiveDiscrete','URL Promise/manifest flags/字体','低层吞错，错误可延迟','失败Promise不清理','静态确认'],
['r2','idle/basic/data/ui/角色/boards','F _0x10a55a.loadProgressiveDiscrete','同上','loadGroups可tearDown但不是所有低层错误上冒','extra选项未转发','静态确认'],
['url','资源URL去重与解析','D502000–503500；1193900–1196100','u[url] Promise/h[url]对象','单项catch空，不清拒绝Promise','不是五次重试','静态确认'],
['gb','GB fetch/inflate/量化/CPU几何','D697881；1472500；738000；geometry-code.txt','HTTP/typed buffer/SceneLibrary','不验response.ok；格式/JSON/inflate可错','默认本地；Worker任务未启用','静态确认；样本BLOCKED'],
['image','图片fetch/decode/atlas','D639646–641000','HTTP/bitmap/BaseTexture/Texture','无createImageBitmap分支缺onerror可pending','URL失败缓存残留','静态确认'],
['gl','纹理/几何首次GPU上传','D316951；398649；resource-final.txt','CONTEXT_UID/dirtyId/GLTexture/Buffer','主动预上传默认false；实际调用未测','context变化需重新上传','未实测（机制静态）'],
['shader','shader反射与实际context编译','D374249；final-probe glPrograms','Program/测试context/renderer context/驱动','LINK_STATUS失败可能null/后续异常','无自动修复证明','未实测（机制静态）'],
['audio','音频注册/解码/解锁','F _0x1b19e9；D1067196/_unlockAudio','Howl/AudioBuffer/AudioContext','loaderror/codec/手势限制','注册不等于完成，未等事件','未实测（机制静态）'],
['title','逻辑标题/LoadingFinished','F title-final；core207255','scene/manifest flags','open不等于presented；统计非ZIP','不适用','静态确认'],
['full','后续chunks/game full','F loadProgressiveDiscrete R5','同URL与manifest缓存','可能与用户点击并发','同资源层限制','静态确认'],
['start','自然开始输入与角色栅栏','F _0x52ede7.startGame/nav.toGame','selected角色Promise/存档/firstRun','角色等待/遮罩/非首轮ad可阻塞','无统一timeout','静态确认'],
['running','intro结束/RUNNING','F runWithIntro/runFromIntro','游戏状态/输入enabled','gameplayStart早于RUNNING','不适用','静态确认'],
['present','首帧及真实可控动作','D StagePlugin.update；F _0x618007','GPU/frame/input focus','尚无浏览器呈现/动作响应证据','需要自然运行','BLOCKED']
];
const nodes=records.map(([id,label,evidence,cache,error,retry,status])=>({id,label,evidence,cache,error,retry,status}));
const triples=[['zip','unpack','宿主链待证'],['unpack','shell','URL导航待证'],['shell','iframe','无桥先赋src；有桥load后赋src'],['iframe','poki','stub/parser'],['poki','boot','init settle后'],['boot','webpack','动态并发脚本+chunk栅栏'],['webpack','platform','entry init'],['platform','manifest','平台await→插件初始化'],['manifest','r1','manager初始化'],['r1','r2','串行await'],['r2','url','按组收集URL并发Promise'],['url','gb','扩展名选择loader'],['url','image','扩展名/atlas parser'],['gb','gl','CPU Buffer不是GPU上传'],['image','gl','默认非强制加载期上传'],['gl','shader','绘制时可绑定shader；非严格全局顺序'],['r2','audio','注册但不等解码'],['r2','title','基础组await后createGame/title/SDK'],['title','full','后续await'],['title','start','自然点击/Space且无遮罩'],['start','running','角色资源/intro等条件'],['running','present','真实事件改变角色并后续呈现；待证'],['gl','present','GPU工作不等于composite'],['shader','present','编译成功不等于帧呈现']];
fs.writeFileSync('cold_start_dependencies.json',JSON.stringify({scope:'88788同包冷启动；逻辑依赖非实测时序',offset_unit:'0-based UTF-16 JavaScript characters',nodes,edges:triples.map(([from,to,condition])=>({from,to,condition}))},null,2));
const csv=x=>'"'+String(x).replaceAll('"','""')+'"';
fs.writeFileSync('cold_start_dependencies.csv',[Object.keys(nodes[0]).map(csv).join(','),...nodes.map(n=>Object.values(n).map(csv).join(','))].join('\n')+'\n');
console.log('依赖JSON/CSV生成：'+nodes.length+'节点、'+triples.length+'边');
