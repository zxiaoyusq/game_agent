// G0 只读取证：不执行参考脚本，不改原游戏，不安装依赖。
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
const root=process.cwd(), out=path.join(root,'docs/evidence');
await fs.mkdir(out,{recursive:true});
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const json=async (name,value)=>fs.writeFile(path.join(out,name),JSON.stringify(value,null,2)+'\n');
const csv=async(name,columns,rows)=>fs.writeFile(path.join(out,name),[columns,...rows.map(r=>columns.map(k=>r[k]??''))].map(r=>r.map(v=>'"'+String(typeof v==='object'?JSON.stringify(v):v).replaceAll('"','""')+'"').join(',')).join('\n')+'\n');
const input={};for(const name of ['config.json','2277227.json','__game-scripts.js']){const b=await fs.readFile(path.join(root,'reference-inputs/g0',name));input[name]={bytes:b.length,sha256:hash(b)};}
const config=JSON.parse(await fs.readFile(path.join(root,'reference-inputs/g0/config.json'),'utf8'));
const scene=JSON.parse(await fs.readFile(path.join(root,'reference-inputs/g0/2277227.json'),'utf8'));
const text=await fs.readFile(path.join(root,'reference-inputs/g0/__game-scripts.js'),'utf8');
const archive=JSON.parse(await fs.readFile(path.join(out,'g0-archive.json'),'utf8'));
if(archive.entries.length!==30||archive.entries.reduce((n,e)=>n+e[1],0)!==archive.uncompressed_bytes)throw Error('ZIP 清单字节/数量不一致');
for(const [n,v] of Object.entries(input)){const e=archive.entries.find(e=>e[0]==='game/'+n);if(!e||e[1]!==v.bytes||e[2]!==v.sha256)throw Error('研究副本哈希不一致：'+n);}
// 在首次更新前保留历史报告；历史不是当前验证。
const hist=path.join(root,'workflow/history/g0-before');await fs.mkdir(hist,{recursive:true});
for(const n of ['workflow/prototype.md','docs/README.md','docs/UNKNOWNS.md','docs/_EVIDENCE_INDEX.md','docs/01-入口与引擎.md','docs/02-玩法与数据.md','docs/03-资源与场景.md','docs/04-宿主与运行验证.md','docs/evidence/environment.json']){const dest=path.join(hist,n.replaceAll('/','__'));try{await fs.access(dest);}catch{await fs.copyFile(path.join(root,n),dest);}}
const registrations=[...text.matchAll(/(?:var\s+)?(\w+)\s*=\s*pc\.createScript\(['"]([^'"]+)['"]\)/g)].map(m=>({symbol:m[1],name:m[2],offset:m.index}));
const methods=[...text.matchAll(/(\w+)\.prototype\.(\w+)\s*=\s*function/g)].map(m=>({symbol:m[1],method:m[2],offset:m.index}));
const groups=[{scope:'scene',entities:scene.entities},...Object.entries(config.assets).filter(([,a])=>a.type==='template').map(([id,a])=>({scope:'template:'+id,entities:a.data?.entities??{}}))];
const consumers={};const refs=[];
function walk(v,location,owner){if(Array.isArray(v))v.forEach((x,i)=>walk(x,location+'/'+i,owner));else if(v&&typeof v==='object')Object.entries(v).forEach(([k,x])=>walk(x,location+'/'+k,owner));else if((typeof v==='number'||typeof v==='string')&&config.assets[String(v)]){(consumers[v]??=[]).push(location);refs.push({asset_id:String(v),owner,location});}}
walk(scene,'scene','scene');for(const [id,a] of Object.entries(config.assets))walk(a.data,'asset:'+id+'/data','asset:'+id);
const assets=Object.entries(config.assets).map(([id,a])=>({id,name:a.name,type:a.type,preload:a.preload,url:a.file?.url??'',declared_bytes:a.file?.size??'',archive_bytes:archive.entries.find(e=>e[0]==='game/'+a.file?.url)?.[1]??'',file_status:!a.file?.url?'embedded':archive.entries.some(e=>e[0]==='game/'+a.file.url)?'present':'missing',consumers:(consumers[id]??[]).join(';'),render_index:a.data?.renderIndex??'',container_id:a.data?.containerAsset??''}));
const nodes=[],bindings=[],models=[];
for(const g of groups)for(const [id,e]of Object.entries(g.entities??{})){const c=e.components??{};nodes.push({scope:g.scope,id,name:e.name,parent:e.parent,enabled:e.enabled,position:e.position,rotation:e.rotation,scale:e.scale,components:Object.keys(c).join(';'),text:c.element?.text??'',sprite_id:c.element?.spriteAsset??'',font_id:c.element?.fontAsset??'',anchor:c.element?.anchor??'',pivot:c.element?.pivot??'',width:c.element?.width??'',height:c.element?.height??'',use_input:c.element?.useInput??''});for(const [name,s]of Object.entries(c.script?.scripts??{}))bindings.push({scope:g.scope,entity:id,node:e.name,script:name,enabled:s.enabled,attributes:s.attributes});if(c.render||c.collision)models.push({scope:g.scope,entity:id,node:e.name,parent:e.parent,position:e.position,rotation:e.rotation,scale:e.scale,render:c.render??{},collision:c.collision??{},rigidbody:c.rigidbody??{},scripts:c.script?.scripts??{}});}
const scriptAssets=assets.filter(a=>a.type==='script').map(a=>({...a,loader:config.application_properties.scripts.includes(Number(a.id)),registrations:Object.keys(config.assets[a.id].data?.scripts??{}).join(';')}));
await csv('zip_entries.csv',['path','bytes','sha256'],archive.entries.map(e=>({path:archive.base+e[0],bytes:e[1],sha256:e[2]})));
await csv('assets.csv',Object.keys(assets[0]),assets);await csv('scripts_index.csv',Object.keys(scriptAssets[0]),scriptAssets);await csv('registrations.csv',['symbol','name','offset'],registrations);await csv('methods.csv',['symbol','method','offset'],methods);await csv('nodes.csv',Object.keys(nodes[0]),nodes);await csv('asset_consumers.csv',['asset_id','owner','location'],refs);await json('script-bindings.json',bindings);await json('model-contracts.json',models);
const tally=items=>items.reduce((a,k)=>(a[k]=(a[k]??0)+1,a),{});
const summary={stage:'G0 静态基线，不是运行验收',inputs:input,counts:{archive_files:30,archive_uncompressed_bytes:archive.uncompressed_bytes,config_assets:assets.length,asset_types:tally(assets.map(a=>a.type)),loader_scripts:config.application_properties.scripts.length,config_script_entries:scriptAssets.length,registered_scripts:registrations.length,scene_entities:Object.keys(scene.entities).length,template_entities:nodes.length-Object.keys(scene.entities).length},registered_names:registrations.map(r=>r.name),non_loader_scripts:scriptAssets.filter(a=>!a.loader).map(a=>({id:a.id,name:a.name})),missing_config_files:assets.filter(a=>a.file_status==='missing'),application_properties:config.application_properties,scene_render_settings:scene.settings.render,static_checks:{input_hashes:'PASS',json_parse:'PASS',archive_inventory_count_and_sum:'PASS',reference_code_executed:false},limits:{browser:'BLOCKED：原型阶段未安装浏览器；本机证据未落盘',glb:'BLOCKED：平台拒绝提取 .glb，未解析内部网格',import:'BLOCKED：source_import=null；无正式导入工具'}};
await json('g0-static-summary.json',summary);
const env={node:process.version,browserPackages:{}};for(const name of ['playwright','@playwright/test','puppeteer']){try{await import(name);env.browserPackages[name]={available:true};}catch(e){env.browserPackages[name]={available:false,error:e.code};}}await json('g0-environment.json',env);
console.log('G0 只读取证通过：'+JSON.stringify(summary.counts));console.log('研究副本哈希匹配；未执行原脚本；浏览器、GLB、导入门禁不据此通过。');
