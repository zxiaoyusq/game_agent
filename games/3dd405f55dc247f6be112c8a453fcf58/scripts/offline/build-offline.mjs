// 在此目录 npm ci 后使用：node build-offline.mjs <H5 发布目录> <新 HTML 文件>
// 仅针对本项目已打包的 H5。运行时只依赖 Chromium 自带的解压、Blob 和导入映射。
import {readFileSync, readdirSync, mkdirSync, writeFileSync} from 'node:fs';
import {resolve, dirname, extname, sep, posix} from 'node:path';
import {gzipSync} from 'node:zlib';
import {parse} from 'acorn';

if (process.argv.length !== 4 || !/\.html?$/i.test(process.argv[3])) {
  console.error('用法：node build-offline.mjs <H5 发布目录> <新 HTML 文件>');
  process.exit(1);
}
const root = resolve(process.argv[2]);
const output = resolve(process.argv[3]);
if (output.startsWith(root + sep)) throw new Error('请将 HTML 输出到发布目录之外。');
const types = {
  '.webp':'image/webp', '.png':'image/png', '.svg':'image/svg+xml', '.jpg':'image/jpeg',
  '.ogg':'audio/ogg', '.mp3':'audio/mpeg', '.mjs':'text/javascript', '.js':'text/javascript',
  '.css':'text/css', '.json':'application/json', '.spinejson':'application/json',
  '.particlefx':'text/plain', '.txt':'text/plain', '.woff2':'font/woff2'
};

// 只修改模块导入和资源读取的表达式，不改动游戏逻辑、规则或存档键。
function linkModule(source, file) {
  const changes = [];
  function change({start, end}, text) {
    changes.push({start, end, text});
  }
  function wrap(node, method) {
    if (!node) return;
    change({start:node.start, end:node.start}, 'globalThis.__localH5.' + method + '(');
    change({start:node.end, end:node.end}, ')');
  }
  function walk(node) {
    if (!node?.type) return;
    // Blob 模块没有真实目录，用导入映射绑定原来的相对路径。
    if (['ImportDeclaration','ExportNamedDeclaration','ExportAllDeclaration','ImportExpression'].includes(node.type) && node.source) {
      const name = node.source.value;
      if (!name?.startsWith('.')) throw new Error('模块需要本地相对路径：' + file);
      change(node.source, JSON.stringify('pack/' + posix.join(posix.dirname(file), name)));
    }
    if (node.type === 'MemberExpression' && node.object.type === 'MetaProperty' && node.property.name === 'url') {
      change(node, 'new URL(' + JSON.stringify(file) + ', document.baseURI).href');
    }
    if (node.type === 'NewExpression' && node.callee.name === 'Audio') wrap(node.arguments[0], 'url');
    if (node.type === 'CallExpression') {
      if (node.callee.name === 'fetch') change(node.callee, 'globalThis.__localH5.fetch');
      if (node.callee.property?.name === 'setProperty') wrap(node.arguments[1], 'css');
      if (node.callee.property?.name === 'setAttribute' && ['src','href'].includes(node.arguments[0]?.value)) wrap(node.arguments[1], 'url');
    }
    if (node.type === 'AssignmentExpression') {
      const name = node.left.property?.name;
      if (['src','href'].includes(name)) wrap(node.right, 'url');
      if (['background','backgroundImage','cssText'].includes(name)) wrap(node.right, 'css');
    }
    for (const child of Object.values(node)) {
      if (Array.isArray(child)) child.forEach(walk);
      else if (child?.type) walk(child);
    }
  }
  walk(parse(source, {ecmaVersion:'latest', sourceType:'module'}));
  // 从后向前替换，保证前面节点的偏移量不变。
  changes.sort((a,b) => b.start - a.start || b.end - a.end);
  for (const {start,end,text} of changes) source = source.slice(0,start) + text + source.slice(end);
  return source;
}

// 此函数会原样写入 HTML，在浏览器中还原各文件。二进制资源只解压，不重编码。
async function startOffline() {
  const packed = document.getElementById('local-h5');
  const binary = atob(packed.textContent);
  packed.remove();
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < bytes.length; i++) bytes[i] = binary.charCodeAt(i);
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  const archive = new Uint8Array(await new Response(stream).arrayBuffer());
  const header = archive.indexOf(10);
  const {files, scripts} = JSON.parse(new TextDecoder().decode(archive.subarray(0,header)));
  const resources = new Map();
  let offset = header + 1;
  for (const [name,type,size] of files) {
    resources.set(name, new Blob([archive.subarray(offset, offset + size)], {type}));
    offset += size;
  }

  // 在原目录结构中解析 CSS、模块和页面的相对路径。缺失时绝不回退到外部网络。
  const root = new URL('.', document.baseURI);
  function relative(path, base = root) {
    const url = new URL(path, base);
    url.search = url.hash = '';
    if (!url.href.startsWith(root.href)) throw new Error('资源超出离线包范围：' + path);
    return decodeURIComponent(url.href.slice(root.href.length));
  }
  const urls = new Map();
  function url(path, base) {
    if (/^(?:blob:|data:)/.test(path)) return path;
    const name = relative(path, base);
    if (!resources.has(name)) throw new Error('离线包缺少资源：' + name);
    if (!urls.has(name)) urls.set(name, URL.createObjectURL(resources.get(name)));
    return urls.get(name);
  }
  function css(value, base) {
    if (typeof value !== 'string') return value;
    return value.replace(/\/\*[\s\S]*?\*\/|url\(\s*(["']?)(.*?)\1\s*\)/gi,
      (match, quote, path) => path === undefined ? match : 'url("' + url(path,base) + '")');
  }
  globalThis.__localH5 = {
    url, css,
    async fetch(path) {
      const blob = resources.get(relative(path));
      return blob ? new Response(blob) : new Response(null, {status:404});
    }
  };

  // 样式表中的 url() 以样式表所在目录为基准。先还原样式，再启动游戏。
  for (const el of document.querySelectorAll('[data-pack-href],[data-pack-src]')) {
    const path = el.dataset.packHref ?? el.dataset.packSrc;
    if (el.rel === 'stylesheet') {
      const style = document.createElement('style');
      const source = await resources.get(relative(path)).text();
      style.textContent = css(source, new URL(path, root));
      el.replaceWith(style);
    } else if (el.dataset.packHref) el.href = url(path);
    else el.src = url(path);
  }
  const imports = {};
  for (const [name,blob] of resources) {
    if (blob.type === 'text/javascript') imports['pack/' + name] = url(name);
  }
  const map = document.createElement('script');
  map.type = 'importmap';
  map.textContent = JSON.stringify({imports});
  document.head.append(map);

  // 先加载 Fengari，待全局 Lua 运行库就绪后，再按入口顺序执行游戏模块。
  for (const [path, isModule] of scripts) {
    await new Promise((accept, reject) => {
      const script = document.createElement('script');
      if (isModule) script.type = 'module';
      script.onload = accept;
      script.onerror = () => reject(new Error('无法加载离线脚本：' + path));
      script.src = url(path);
      document.head.append(script);
    });
  }
}

// 保留入口结构，在解析 HTML 时先阻止浏览器请求任何原路径。
const scripts = [];
const csp = "default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' blob:; style-src 'unsafe-inline'; img-src blob: data:; media-src blob:; font-src data: blob:; connect-src 'none'; base-uri 'none'; form-action 'none'";
let html = readFileSync(resolve(root,'index.html'), 'utf8')
  .replace(/<meta\b[^>]*http-equiv=["']Content-Security-Policy["'][^>]*>/gi, '')
  .replace(/<head\b[^>]*>/i, tag => tag + '\n  <meta http-equiv="Content-Security-Policy" content="' + csp + '">')
  .replace(/<script\b([^>]*\bsrc\s*=\s*["']([^"']+)["'][^>]*)>\s*<\/script>/gi, (_, attrs, path) => {
    scripts.push([path, /\btype\s*=\s*["']module["']/i.test(attrs)]);
    return '';
  })
  .replace(/<(link|img|audio|source|video)\b[^>]*>/gi, tag => tag.replace(/\s(src|href)\s*=/i, ' data-pack-$1='));
if (!scripts.length || !/<\/body>/i.test(html)) throw new Error('未找到 H5 外部脚本或页面正文。');

// 按原始字节拼接文件，仅对总包做一次无损 gzip 和 Base64，避免重复嵌入图集和音频。
const files = [], contents = [];
let license = '';
for (const entry of readdirSync(root, {recursive:true, withFileTypes:true})) {
  if (!entry.isFile()) continue;
  const path = resolve(entry.parentPath, entry.name);
  const name = path.slice(root.length + 1).split(sep).join('/');
  const ext = extname(name).toLowerCase();
  if (!types[ext]) continue;
  let bytes = readFileSync(path);
  if (name === 'vendor/fengari-license.txt') {
    license = '<!--\n' + bytes.toString() + '\n-->\n';
    continue;
  }
  if (ext === '.mjs') bytes = Buffer.from(linkModule(bytes.toString(), name));
  files.push([name, types[ext], bytes.length]);
  contents.push(bytes);
}

// 静态引用若指向已被裁掉的文件，在生成时直接报出路径，避免交付空白页。
const paths = new Set(files.map(([name]) => name));
function checkResource(file, source) {
  if (source.startsWith('data:')) return;
  const base = 'file:///pack/';
  const href = new URL(source, new URL(file, base));
  href.search = href.hash = '';
  if (!href.href.startsWith(base) || !paths.has(decodeURIComponent(href.href.slice(base.length)))) {
    throw new Error(file + ' 引用了包外资源或缺失文件：' + source);
  }
}
for (const [path] of scripts) checkResource('index.html', path);
for (const [,path] of html.matchAll(/data-pack-(?:href|src)=\s*["']([^"']+)["']/gi)) checkResource('index.html', path);
files.forEach(([name,type], index) => {
  if (type !== 'text/css') return;
  const css = contents[index].toString().replace(/\/\*[\s\S]*?\*\//g, '');
  for (const [,,path] of css.matchAll(/url\(\s*(["']?)(.*?)\1\s*\)/gi)) checkResource(name, path);
});

const header = Buffer.from(JSON.stringify({files, scripts}) + '\n');
const archive = gzipSync(Buffer.concat([header, ...contents]), {level:9}).toString('base64');
const tail = license + '<script type="application/octet-stream" id="local-h5">' + archive + '</script>\n' +
  '<script>(' + startOffline.toString() + ')().catch(error => {\n' +
  '  console.error("离线包启动失败", error);\n' +
  '  const message = document.getElementById("boot") || document.body.appendChild(document.createElement("p"));\n' +
  '  message.hidden = false; message.textContent = "离线包启动失败：" + error.message;\n' +
  '});</script>\n';
html = html.replace(/<\/body>/i, () => tail + '</body>');
mkdirSync(dirname(output), {recursive:true});
writeFileSync(output, html, {flag:'wx'});
console.log('离线 HTML 已生成，内含 %d 个文件，大小 %s MiB，路径为 %s', files.length, (Buffer.byteLength(html)/1048576).toFixed(2), output);
