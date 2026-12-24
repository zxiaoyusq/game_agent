// 用法：node scripts/build-release.mjs <新的输出目录>
// 默认无损复制音频。可通过 FFMPEG_PATH 指定支持 libvorbis 的 ffmpeg，单独压缩背景乐。
import {execFileSync} from 'node:child_process';
import {chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync} from 'node:fs';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

if (process.argv.length !== 3 || !process.argv[2].trim()) {
  console.error('用法：node scripts/build-release.mjs <新的输出目录>');
  process.exit(1);
}
const output = resolve(process.argv[2]);
if (existsSync(output)) throw new Error('输出目录已存在，请指定新目录：' + output);

const root = fileURLToPath(new URL('../', import.meta.url));
const readJson = file => JSON.parse(readFileSync(join(root, file), 'utf8'));
const game = 'defold/sources/game/';
const theme = 'public/assets/savanna/';
const skinFile = theme + 'skin-map.json';
const music = game + 'sounds/both/music_1.ogg';

// 以浏览器实际加载的文件为准，原样保留 Lua 脚本、全部关卡、平台配置和授权。
const files = new Set([
  'index.html', theme + 'safari-tiles.svg', 'vendor/fengari-web.js', 'vendor/fengari-license.txt',
  'game-data/lua.json', 'defold/platforms/poki/custom/manifest.json',
  'defold/custom/languages/en.json', 'defold/custom/languages/ru.json',
  'h5/particles.json', skinFile, music, game + 'sounds/both/chest_lock.ogg'
]);
for (const file of readdirSync(join(root, 'h5'))) {
  if (/\.(mjs|css)$/.test(file)) files.add('h5/' + file);
}

// 整个主题目录中的 WebP 都要打包，包括直接在 HTML 和样式表中引用的图片。
for (const file of readdirSync(join(root, theme), {recursive: true})) {
  if (/\.webp$/i.test(file)) files.add(join(theme, file));
}
const skin = readJson(skinFile);
for (const {file} of [...Object.values(skin.wholeImages), ...Object.values(skin.sheets)]) {
  if (!files.has(join(theme, file))) throw new Error('缺少主题 WebP 文件：' + file);
}
// 校验地图及每组图集中末帧的坐标，防止资源存在但未注册。
for (const [sheet, names] of Object.entries(skin.indices)) {
  const {size,cell,columns}=skin.sheets[sheet];
  if(size[0]!==columns*cell[0] || size[1]<Math.ceil(names.length/columns)*cell[1]){
    throw new Error('图集尺寸有误：'+sheet);
  }
}
if(skin.indices.flora?.join()!=='tree_1,tree_2,tree_3')throw new Error('缺少地区插图');
for(const id of ['eggs','fauna']){
  const {size,cell}=skin.sheets[id];
  if(size[0]*size[1]!==40*cell[0]*cell[1])throw new Error('图集数量有误：'+id);
}
// 精简包省略了原版棋盘和图集，只有完整工程支持切换回原图。
skin.originalArt = false;

// 原样保留骨骼、时间轴和粒子文件，校验每个附件均已映射到新图。
for (const name of ['finger', 'chest_2', 'chest_3', 'chest_4', 'chest_6']) {
  const rig = game + 'animations/' + name + '/' + name + '.spinejson';
  files.add(rig);
  const {attachments} = readJson(rig).skins.find(s => s.name === 'default');
  for (const slot of Object.values(attachments)) {
    for (const [key, attachment] of Object.entries(slot)) {
      const id=attachment.path ?? key;
      const path=theme+'rig/'+(skin.rigAliases[id] ?? id)+'.webp';
      if (!files.has(path)) throw new Error('缺少动画附件：'+path);
    }
  }
}
for (const path of [
  'bomb_explosion/bomb_explosion', 'bomb_barker/bomb_barker', 'rockets/expl_rocket',
  'rockets/fly_rocket', 'tutorial_tips', 'gift_popup'
]) files.add(game + 'particles/' + path + '.particlefx');

// 保留 game.mjs 中各玩法、结算及特殊机关触发的音效。
for (const name of [
  'game_plates_appear', 'monster_change', 'game_shuffle', 'round_win', 'game_win', 'game_defeat',
  'booster_hint', 'game_plate_change', 'game_plate_select', 'booster_rocket', 'game_wood',
  'game_plate_match', 'game_m_ice_crash', 'game_m_bomb_counter', 'game_m_convey', 'game_m_wind',
  'game_m_bomb_explosion'
]) files.add(game + 'sounds/game/' + name + '.ogg');

// 单独新建输出目录，不覆盖已有工程或发布包。
mkdirSync(dirname(output), {recursive: true});
mkdirSync(output);
let bytes = 0;
for (const file of files) {
  const source = join(root, file);
  const target = join(output, file);
  mkdirSync(dirname(target), {recursive: true});
  if (file === skinFile) {
    writeFileSync(target, JSON.stringify(skin));
  } else if (file === music && process.env.FFMPEG_PATH) {
    execFileSync(process.env.FFMPEG_PATH, [
      '-v', 'error', '-nostdin', '-i', source, '-c:a', 'libvorbis',
      '-ar', '32000', '-ac', '1', '-q:a', '2', target
    ]);
    console.log('发布包的背景乐已转为 32 kHz 单声道 Vorbis。');
  } else {
    copyFileSync(source, target);
  }
  // 部分源码仅文件所有者可读，发布后的静态文件也需要允许服务器账户读取。
  chmodSync(target, 0o644);
  bytes += statSync(target).size;
}
console.log('已生成 H5 发布包，共 %d 个文件，%s MiB，目录为 %s', files.size, (bytes / 1048576).toFixed(2), output);
