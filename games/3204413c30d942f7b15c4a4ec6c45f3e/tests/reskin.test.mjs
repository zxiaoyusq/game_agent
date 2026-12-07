import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { deflateSync } from 'node:zlib';
import { artRows, baseline, LOGO, plan, ROOT, run, sourceState } from '../tools/reskin/reskin.mjs';
import { sha, webp } from '../tools/reskin/images.mjs';

const original = await sourceState(ROOT);
const fixtureID = 'synthetic.assets::9007199254740993';
const fixture = () => ({input: {sha256: baseline.input.sha256, engineVersion: 'synthetic-test-only'}, counts: {Sprite: 1},
  assets: [{id: fixtureID, container: 'synthetic.assets', pathId: '9007199254740993', type: 'Sprite', name: 'Fixture', categoryCandidate: 'ui',
    unityMetadata: {rect: [0, 0, 1, 1], pivot: [0.5, 0.5], offset: [0, 0]}, decoded: {file: 'export/fixture.png', size: [1, 1], pixelSha256: 'a'.repeat(64), pngSha256: 'b'.repeat(64), alphaExtrema: [255, 255], alphaBounds: [0, 0, 1, 1]}}], emptyTextures: [], errors: []});

async function workspace(t) {
  const root = await fs.mkdtemp(path.join(tmpdir(), 'reskin-test-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  for (const [p, bytes] of original.files) {
    const f = path.join(root, p);
    await fs.mkdir(path.dirname(f), {recursive: true});
    await fs.writeFile(f, bytes);
  }
  await fs.mkdir(path.join(root, 'inputs'));
  const put = (p, data) => fs.writeFile(path.join(root, p), Buffer.isBuffer(data) ? data : JSON.stringify(data));
  const cli = (...args) => JSON.parse(execFileSync(process.execPath, [path.join(ROOT, 'tools/reskin/reskin.mjs'), ...args, '--root', '.'], {cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe']}));
  return {root, put, cli};
}
function chunk(name, data) {
  const h = Buffer.alloc(8);
  h.write(name); h.writeUInt32LE(data.length, 4);
  return Buffer.concat([h, data, Buffer.alloc(data.length % 2)]);
}
function riff(chunks) {
  const body = Buffer.concat([Buffer.from('WEBP'), ...chunks]), h = Buffer.alloc(8);
  h.write('RIFF'); h.writeUInt32LE(body.length, 4);
  return Buffer.concat([h, body]);
}
function variant(stripAlpha = false) {
  const bytes = original.files.get(LOGO), chunks = new Map();
  for (let i = 12; i < bytes.length;) {
    const n = bytes.readUInt32LE(i + 4);
    chunks.set(bytes.toString('ascii', i, i + 4), Buffer.from(bytes.subarray(i + 8, i + 8 + n)));
    i += 8 + n + (n % 2);
  }
  const ext = chunks.get('VP8X') ?? Buffer.alloc(10);
  ext.writeUIntLE(original.logo.width - 1, 4, 3); ext.writeUIntLE(original.logo.height - 1, 7, 3);
  ext[0] |= 4;
  if (stripAlpha) { ext[0] &= ~16; chunks.delete('ALPH'); }
  chunks.set('VP8X', ext);
  chunks.set('XMP ', Buffer.from('<x:xmpmeta xmlns:x="adobe:ns:meta/">isolated-test</x:xmpmeta>'));
  return riff(['VP8X', 'ICCP', 'ALPH', 'VP8 ', 'VP8L', 'EXIF', 'XMP '].filter(k => chunks.has(k)).map(k => chunk(k, chunks.get(k))));
}
function tinyPng() {
  const part = (name, payload) => {
    const out = Buffer.alloc(12 + payload.length);
    out.writeUInt32BE(payload.length); out.write(name, 4); payload.copy(out, 8);
    let crc = -1;
    for (const byte of out.subarray(4, out.length - 4)) {
      crc ^= byte;
      for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
    out.writeUInt32BE((~crc) >>> 0, out.length - 4);
    return out;
  };
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), part('IHDR', Buffer.from('00000001000000010806000000', 'hex')),
    part('IDAT', deflateSync(Buffer.from([0, 1, 2, 3, 255]))), part('IEND', Buffer.alloc(0))]);
}

test('actual imported baseline, WebP and exact original candidate/rollback', async t => {
  const {root, cli} = await workspace(t);
  assert.equal(original.files.size, 11);
  assert.deepEqual([original.logo.format, original.logo.width, original.logo.height], ['WebP', 800, 800]);
  t.diagnostic(JSON.stringify(original.logo));
  assert.equal(cli('baseline').verifiedFiles.length, 11);
  for (const [action, out] of [['make', 'candidate'], ['rollback', 'rolled-back']]) {
    assert.equal(cli(action, '--out', out).files, 11);
    assert.equal(cli('verify', '--out', out).files, 11);
    for (const [p, bytes] of original.files) assert.deepEqual(await fs.readFile(path.join(root, out, p)), bytes, p);
  }
  assert.throws(() => cli('make', '--out', 'candidate/nested'), /nested inside another game directory/);
  await fs.writeFile(path.join(root, 'candidate/index.html'), 'modified');
  assert.throws(() => cli('verify', '--out', 'candidate'), /index.html: File bytes differ/);
  await fs.writeFile(path.join(root, '_headers'), 'modified');
  assert.throws(() => cli('baseline'), /Original size\/SHA-256 mismatch: _headers/);
});

test('art JSON checks identity, metadata, int64 and duplicates; PNG is editor-only', async t => {
  const {root, put, cli} = await workspace(t);
  const valid = fixture();
  assert.equal(artRows(valid).size, 1);
  assert.throws(() => artRows({...valid, input: {...valid.input, sha256: '0'.repeat(64)}}), /source identity/);
  assert.throws(() => artRows({...valid, assets: [...valid.assets, ...valid.assets]}), /Duplicate/);
  assert.throws(() => artRows({...valid, emptyTextures: valid.assets}), /Duplicate/);
  assert.throws(() => artRows({...valid, assets: [{...valid.assets[0], pathId: 9007199254740992}]}), /container\/pathId/);
  assert.throws(() => artRows({...valid, assets: [{...valid.assets[0], id: 'wrong'}]}), /stable ID mismatch/);
  assert.throws(() => artRows({...valid, assets: [{...valid.assets[0], decoded: {...valid.assets[0].decoded, alphaExtrema: [256, 0]}}]}), /decoded metadata/);
  await put('inputs/art.json', valid);
  assert.equal(cli('validate-art', '--art', 'inputs/art.json').matchesReportedSha256, false);
  await put('inputs/recolor.png', tinyPng());
  await put('inputs/request.json', {artBaseline: 'inputs/art.json', items: [{id: fixtureID, replacement: 'inputs/recolor.png'}, {id: LOGO, replacement: null}]});
  const args = ['--request', 'inputs/request.json'];
  const reviewed = cli('plan', ...args);
  assert.equal(reviewed.items[0].status, 'pending-editor-writeback');
  assert.equal(reviewed.items[0].candidate.format, 'PNG');
  assert.deepEqual(reviewed.items[0].unity.unityMetadata, valid.assets[0].unityMetadata);
  assert.equal(reviewed.items[1].status, 'original-placeholder');
  await put('inputs/review.json', reviewed);
  assert.deepEqual(cli('audit', ...args, '--review', 'inputs/review.json'), reviewed);
  assert.equal(cli('make', ...args, '--review', 'inputs/review.json', '--out', 'candidate').files, 11);
  for (const [p, bytes] of original.files) assert.deepEqual(await fs.readFile(path.join(root, 'candidate', p)), bytes, p);
  const broken = tinyPng(); broken[41] ^= 1;
  await put('inputs/recolor.png', broken);
  assert.throws(() => cli('audit', ...args, '--review', 'inputs/review.json'), /PNG chunk size\/CRC/);
});

test('isolated changed WebP writes only logo, binds review, rejects corrupt/wrong files and is reversible', async t => {
  const {root, put, cli} = await workspace(t);
  const changed = variant();
  assert.notEqual(sha(changed), sha(original.files.get(LOGO)));
  const request = {items: [{id: LOGO, replacement: 'inputs/logo.webp'}]};
  const args = ['--request', 'inputs/request.json'];
  await put('inputs/request.json', request);
  await put('inputs/logo.webp', original.files.get(LOGO));
  assert.equal(cli('make', ...args, '--out', 'explicit-original').logoSha256, sha(original.files.get(LOGO)));
  assert.equal(cli('verify', '--out', 'explicit-original').files, 11);
  await put('inputs/logo.webp', changed);
  const review = cli('plan', ...args);
  assert.equal(review.items[0].status, 'isolated-logo-replacement');
  await put('inputs/review.json', review);
  assert.equal(cli('make', ...args, '--review', 'inputs/review.json', '--out', 'candidate').logoSha256, sha(changed));
  assert.equal(cli('verify', ...args, '--out', 'candidate').files, 11);
  for (const [p, bytes] of original.files) assert.deepEqual(await fs.readFile(path.join(root, 'candidate', p)), p === LOGO ? changed : bytes);
  assert.throws(() => cli('verify', '--out', 'candidate'), /game\/logo.png: File bytes differ/);
  assert.equal(cli('rollback', '--out', 'rollback').logoSha256, sha(original.files.get(LOGO)));
  await put('inputs/logo.webp', original.files.get(LOGO));
  assert.throws(() => cli('make', ...args, '--review', 'inputs/review.json', '--out', 'rejected'), /Reviewed plan does not match/);
  const wrongSize = Buffer.from(changed);
  const vp8 = wrongSize.indexOf(Buffer.from('VP8 '));
  assert.ok(vp8 > 0);
  wrongSize.writeUIntLE(799 - 1, 24, 3); wrongSize.writeUInt16LE(799, vp8 + 14);
  const rejects = [[tinyPng(), /RIFF\/WebP/], [changed.subarray(0, 50), /RIFF\/WebP/], [wrongSize, /dimensions differ/]];
  if (original.logo.alpha) rejects.push([variant(true), /alpha contract/]);
  for (const [b, pattern] of rejects) {
    await put('inputs/logo.webp', b);
    assert.throws(() => cli('make', ...args, '--out', 'rejected'), pattern);
  }
  await assert.rejects(fs.lstat(path.join(root, 'rejected')), {code:'ENOENT'});
  assert.ok(!(await fs.readdir(root)).some(p => p.startsWith('.reskin-stage-')));
  assert.equal((await sourceState(root)).files.size, 11);
});

test('rejects absolute paths, traversal, linked inputs/outputs, duplicate and protected targets', async t => {
  const {root, cli} = await workspace(t);
  const row = replacement => ({id: LOGO, replacement});
  for (const p of ['../outside.png', '/outside.png', 'C:/outside.png', 'inputs/../x', 'inputs\\x', 'inputs/%2e%2e']) {
    await assert.rejects(plan(root, original, {items: [row(p)]}), /Unsafe relative path/);
    assert.throws(() => cli('make', '--out', p), /Unsafe relative path/);
  }
  await fs.symlink(path.join(root, LOGO), path.join(root, 'inputs/link.png'));
  await fs.symlink(path.join(root, 'inputs'), path.join(root, 'alias'), 'dir');
  await assert.rejects(plan(root, original, {items: [row('inputs/link.png')]}), /linked/);
  assert.throws(() => cli('make', '--out', 'alias/candidate'), /linked/);
  assert.throws(() => cli('make', '--out', 'game/candidate'), /Protected project path/);
  assert.throws(() => cli('make', '--out', 'inputs'), /already exists/);
  await assert.rejects(plan(root, original, {items: [row(null), row(null)]}), /Duplicate replacement target/);
  await assert.rejects(plan(root, original, {items: [{id: 'game/index.html', replacement: null}]}), /protected target/);
  await assert.rejects(plan(root, original, {items: [row('sdk-load-guard.js')]}), /Protected project path/);
  await assert.rejects(run(['verify', '--root', '/tmp', '--out', 'candidate']), /Unsafe relative path/);
  assert.throws(() => webp(Buffer.alloc(20)), /RIFF\/WebP/);
});
