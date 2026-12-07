// 只读环境探查；不安装依赖、不执行参考代码。
import fs from 'node:fs';
const input = 'ref/mcp-inputs/mac-codex/46705bc42e84e70e608483440ccb29fcd81a3e4c778f859b2dd4694664468c7a/Harvest_Simulator.zip';
const result = {node:process.version,cwd:process.cwd(),inputExists:fs.existsSync(input),browserPackages:{}};
for (const name of ['playwright','@playwright/test','puppeteer']) {try {const mod=await import(name); result.browserPackages[name]={available:true,chromiumPath:mod.chromium?.executablePath()};}catch(e){result.browserPackages[name]={available:false,error:e.code};}}
fs.mkdirSync('docs/evidence',{recursive:true});
fs.writeFileSync('docs/evidence/environment.json',JSON.stringify(result,null,2));
console.log(JSON.stringify(result,null,2));
