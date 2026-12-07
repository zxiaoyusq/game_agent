// 仅在无网络的临时沙箱中执行随游戏提供的解码器，沿用网页自身的数据还原接口。
const fs = require('node:fs');

async function decode() {
  require('/codec.cjs');
  const response = new Response(fs.readFileSync('/input.game'));
  const decoded = await globalThis.GamePayloadCodec.decode('game-data.bin', Number(process.argv[2]), () => {}, response);
  fs.writeFileSync('/result', decoded);
}
decode().catch(error => {
  console.error('原工程解码器执行失败', error.message);
  process.exitCode = 1;
});
