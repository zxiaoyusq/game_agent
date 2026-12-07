import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { brotliDecompressSync } from 'node:zlib';
import { artRows, baseline, ROOT } from '../tools/reskin/reskin.mjs';
import { sha } from '../tools/reskin/images.mjs';

export async function writeCoverage(source, logo) {
  const assetRoot = path.join(ROOT, 'reskin_inputs/original_art');
  const read = p => readFile(path.join(assetRoot, p));
  const ledger = await read('art-baseline.json');
  const overlay = JSON.parse(await readFile(path.join(ROOT, 'workflow/skin_map.json')));
  assert.equal(sha(ledger), baseline.reportedArtBaselineSha256);
  assert.equal(sha(await read('art-index.csv')), overlay.objectLedger.imageRowsSha256);
  const data = JSON.parse(ledger);
  const assets = artRows(data);
  const samples = new Map(overlay.samples.flatMap(sample => [sample.assetId, ...sample.spriteIds].map(id => [id, sample])));
  const rows = [];
  for (const item of assets.values()) {
    const { id, type, name, decoded, unityMetadata } = item;
    const png = await read(decoded.file);
    assert.equal(sha(png), decoded.pngSha256, id);
    assert.equal(png.length, decoded.pngBytes, id);
    const ref = unityMetadata.texture;
    const parent = type === 'Texture2D' ? id : ref?.file_id === 0 && ref.path_id ? `${item.container}::${ref.path_id}` : null;
    if (parent) assert.equal(assets.get(parent)?.type, 'Texture2D', id);
    const sample = samples.get(id);
    const held = overlay.holdById[id];
    rows.push({id, type, name, parent, categoryCandidate: item.categoryCandidate, unityMetadata,
      originalExport: {path: `reskin_inputs/original_art/${decoded.file}`, sha256: decoded.pngSha256},
      status: sample ? sample.status : held ? 'retained-review-required' : 'unchanged-unpassed',
      reason: sample?.reason ?? held ?? (overlay.objectLedger.categoryReasons[item.categoryCandidate] ? `${overlay.objectLedger.categoryReasons[item.categoryCandidate]} ` : '') + overlay.objectLedger.defaults.reason,
      generated: sample?.generated ?? null, runtimeAssetWritten: false, visualUseFullyVerified: false});
  }
  for (const item of data.emptyTextures) rows.push({id: item.id, type: 'Texture2D', name: item.name, status: 'retained-empty-no-pixels', reason: overlay.objectLedger.emptyTextures.reason, runtimeAssetWritten: false});
  const sprites = rows.filter(r => r.type === 'Sprite');
  assert.equal(sprites.length, 206);
  assert.equal(rows.length, 429);
  rows.push({id: 'game/logo.png', type: 'external-loading-webp', originalSha256: source.logoSha256, candidate: logo, status: logo.status, runtimeAssetWritten: logo.status === 'isolated-replaced-browser-verified'});
  const report = {scope: '逐件导出哈希、父纹理和接入状态；不推断运行可见性或未索引粒子帧', totalIndexedObjects: 429, verifiedExportPngs: assets.size, spriteParentResolved: sprites.filter(r => r.parent).length, distinctSpriteParents: new Set(sprites.map(r => r.parent).filter(Boolean)).size, rows};
  await writeFile(path.join(ROOT, 'evidence/reskin-coverage.json'), JSON.stringify(report, null, 2) + '\n');
  return {...report, rows: undefined};
}

// Read only the recorded Brotli member and UnityWebData directory. Never write Unity payloads.
export function inspectUnity(data) {
  const raw = brotliDecompressSync(data, {maxOutputLength: 256 * 1024 * 1024});
  const signature = Buffer.from('UnityWebData1.0\0');
  assert.ok(raw.subarray(0, signature.length).equals(signature), 'Unsupported UnityWebData signature');
  const headerEnd = raw.readUInt32LE(signature.length);
  let offset = signature.length + 4;
  assert.ok(headerEnd >= offset && headerEnd <= raw.length);
  const members = [];
  while (offset < headerEnd) {
    assert.ok(offset + 12 <= headerEnd);
    const start = raw.readUInt32LE(offset), size = raw.readUInt32LE(offset + 4), nameSize = raw.readUInt32LE(offset + 8);
    offset += 12;
    assert.ok(nameSize > 0 && offset + nameSize <= headerEnd && start >= headerEnd && start + size <= raw.length);
    const name = raw.toString('utf8', offset, offset + nameSize);
    const bytes = raw.subarray(start, start + size);
    members.push({name, bytes: size, sha256: sha(bytes), unityFs: bytes.subarray(0, 8).equals(Buffer.from('UnityFS\0'))});
    offset += nameSize;
  }
  assert.ok(members.some(member => member.name === 'data.unity3d' && member.unityFs));
  return {sourceSha256: sha(data), decompressedBytes: raw.length, members, writeback: 'not-run; no validated compatible Unity Crunch encoder or UnityFS/SerializedFile native roundtrip'};
}
