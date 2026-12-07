import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';

// Import only the standalone R3 presentation and tab handoff, not shared gameplay files.
const reference='docs/r3-verified-input';
const manifest=JSON.parse(await readFile(`${reference}/transfer-manifest.json`,'utf8'));
export async function installLobby(dist){
  const files={};
  for(const name of ['lobby-match.js','ref-lobby-icons.js','ref-lobby-pattern.svg','ref-lobby-result.js','ref-lobby-stage.js','reference-lobby.css','reference-lobby.html','reference-lobby.js']){
    const path=`src/${name}`,raw=await readFile(`${reference}/${path}`);
    const hash=createHash('sha256').update(raw).digest('hex');
    assert.equal(hash,manifest.files[path]?.sha256,path);
    if(name==='reference-lobby.html'){
      const marker='      <button id="battle"';
      const html=raw.toString('utf8');assert(html.includes(marker));
      await writeFile(`${dist}/${name}`,html.replace(marker,`      <nav id="legacy-nav" aria-label="Training and original modes"><a href="./modes.html">Original modes</a><a href="./index.html?practice">Practice again</a></nav>\n${marker}`));
    }else if(name==='reference-lobby.css'){
      await writeFile(`${dist}/${name}`,Buffer.concat([raw,await readFile('src/r4-lobby-links.css')]));
    }else await writeFile(`${dist}/${name}`,raw);
    files[`${reference}/${path}`]=hash;
  }
  return files;
}
