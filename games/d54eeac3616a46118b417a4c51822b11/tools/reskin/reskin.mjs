#!/usr/bin/env node
import * as fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { need, png, sha, webp } from './images.mjs';

export const baseline = JSON.parse(await fs.readFile(new URL('source.json', import.meta.url), 'utf8'));
export const LOGO = 'game/logo.png';
export const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const digest = /^[a-f0-9]{64}$/;
const own = (o, k) => Object.hasOwn(o, k);
const record = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const text = v => typeof v === 'string' && v.trim().length > 0;
const safeInputTop = new Set(['.game-agent', 'node_modules', 'tools', 'scripts', 'tests', 'docs', 'workflow', 'evidence', ...baseline.files.map(f => f.path.split('/')[0].toLowerCase())]);
const maxFile = 32 * 1024 * 1024;

export function relative(p) {
  need(text(p) && !/[\\:\s\x00-\x1f\x7f%<>"|?*]/u.test(p) && p.split('/').every(s => s && s !== '.' && s !== '..' && !s.endsWith('.') && !/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(s)), `Unsafe relative path: ${p}`);
  return p;
}
function separate(p) {
  relative(p);
  const top = p.split('/')[0].toLowerCase();
  need(!safeInputTop.has(top) && !top.startsWith('.'), `Protected project path: ${p}`);
  return p;
}
async function beneath(root, p, finalKind) {
  const parts = relative(p).split('/');
  let current = root;
  for (const [i, part] of parts.entries()) {
    current = path.join(current, part);
    const stat = await fs.lstat(current).catch(e => e.code === 'ENOENT' ? null : Promise.reject(e));
    const kind = i === parts.length - 1 ? finalKind : 'directory';
    if (kind === 'missing') { need(!stat, `Output already exists: ${p}`); continue; }
    need(stat && !stat.isSymbolicLink() && (kind === 'directory' ? stat.isDirectory() : stat.isFile()), `Missing, linked, or unexpected ${kind}: ${p}`);
    if (kind === 'file') need(stat.size <= maxFile, `File too large: ${p}`);
  }
  return current;
}
async function read(root, p) { return fs.readFile(await beneath(root, p, 'file')); }
async function json(root, p) {
  const bytes = await read(root, separate(p));
  return { data: JSON.parse(bytes.toString('utf8')), sha256: sha(bytes) };
}

export async function sourceState(root) {
  const files = new Map();
  for (const f of baseline.files) {
    const bytes = await read(root, f.path);
    need(bytes.length === f.size && sha(bytes) === f.sha256, `Original size/SHA-256 mismatch: ${f.path}`);
    files.set(f.path, bytes);
  }
  return { files, logo: webp(files.get(LOGO)) };
}
function dimensions(size) {
  const result = Array.isArray(size) ? size : record(size) ? [size.width, size.height] : [];
  need(result.length === 2 && result.every(n => Number.isInteger(n) && n > 0 && n <= 32768), 'Invalid decoded size');
  return result;
}
function stable(row) {
  const pid = row?.pathId;
  need(record(row) && text(row.container) && !row.container.includes('::') && !/[\x00-\x1f\x7f]/u.test(row.container) && (typeof pid === 'string' || Number.isSafeInteger(pid)) && /^-?[1-9]\d{0,18}$/.test(String(pid)), 'Invalid Unity container/pathId');
  const value = BigInt(pid);
  need(value >= -(2n ** 63n) && value < 2n ** 63n && row.id === `${row.container}::${pid}`, 'Unity stable ID mismatch');
  return row.id;
}
export function artRows(data) {
  need(record(data) && record(data.input) && data.input.sha256 === baseline.input.sha256 && text(data.input.engineVersion), 'Art baseline source identity/version missing or invalid');
  if (own(data.input, 'bytes')) need(data.input.bytes === baseline.input.bytes, 'Art baseline source byte count differs');
  if (own(data.input, 'uploadId')) need(data.input.uploadId === baseline.input.uploadId, 'Art baseline upload ID differs');
  need(record(data.counts) && Array.isArray(data.assets) && data.assets.length > 0 && Array.isArray(data.emptyTextures) && Array.isArray(data.errors), 'Invalid art baseline structure');
  const rows = new Map();
  for (const row of data.assets) {
    const id = stable(row);
    need(!rows.has(id), `Duplicate Unity asset ID: ${id}`);
    need(['Texture2D', 'Sprite'].includes(row.type) && typeof row.name === 'string' && record(row.unityMetadata) && record(row.decoded), `Invalid asset row: ${id}`);
    const d = row.decoded;
    dimensions(d.size);
    need(text(d.file) && digest.test(d.pngSha256 ?? '') && digest.test(d.pixelSha256 ?? '') && Array.isArray(d.alphaExtrema) && d.alphaExtrema.length === 2 && d.alphaExtrema.every(n => Number.isInteger(n) && n >= 0 && n <= 255) && d.alphaExtrema[0] <= d.alphaExtrema[1] && (d.alphaBounds === null || Array.isArray(d.alphaBounds) && d.alphaBounds.length === 4 && d.alphaBounds.every(Number.isSafeInteger)), `Invalid decoded metadata: ${id}`);
    rows.set(id, row);
  }
  const ids = new Set(rows.keys());
  for (const row of data.emptyTextures) {
    const id = stable(row);
    need(!ids.has(id), `Duplicate Unity asset ID: ${id}`);
    ids.add(id);
  }
  return rows;
}
async function loadArt(root, p) {
  const file = await json(root, p);
  return { rows: artRows(file.data), reference: { path: p, sha256: file.sha256, matchesReportedSha256: file.sha256 === baseline.reportedArtBaselineSha256,
    engineVersion: file.data.input.engineVersion, reportedCounts: file.data.counts, emptyTextures: file.data.emptyTextures.length, reportedErrors: file.data.errors.length } };
}
function logoReplacement(original, bytes) {
  const info = webp(bytes);
  need(info.width === original.width && info.height === original.height, 'Logo dimensions differ from original');
  // VP8L alpha hint is not proof of opacity; require VP8 for opaque originals.
  need(info.alpha === original.alpha && (original.alpha ? original.alphaChunkSha256 && info.alphaChunkSha256 === original.alphaChunkSha256 : info.encoding === 'VP8'), 'Logo alpha contract differs from original (or unsupported encoding)');
  return info;
}

export async function plan(root, source, request) {
  need(record(request) && Object.keys(request).every(k => ['artBaseline', 'items'].includes(k)) && Array.isArray(request.items), 'Expected request with items[] and optional artBaseline');
  const art = own(request, 'artBaseline') ? await loadArt(root, request.artBaseline) : null;
  const targets = new Set();
  const items = [];
  for (const item of request.items) {
    need(record(item) && Object.keys(item).length === 2 && own(item, 'id') && own(item, 'replacement') && text(item.id) && (item.replacement === null || text(item.replacement)), 'Expected {id, replacement: relative path or null}');
    const {id, replacement} = item;
    need(!targets.has(id), `Duplicate replacement target: ${id}`);
    targets.add(id);
    const row = id === LOGO ? null : art?.rows.get(id);
    need(id === LOGO || row, `Unknown or protected target: ${id}`);
    const expected = id === LOGO ? [source.logo.width, source.logo.height] : dimensions(row.decoded.size);
    const bytes = replacement === null ? null : await read(root, separate(replacement));
    let candidate;
    if (id === LOGO) {
      const original = source.files.get(LOGO), same = !bytes || bytes.equals(original);
      candidate = { path: replacement, sha256: sha(bytes ?? original), ...(same ? source.logo : logoReplacement(source.logo, bytes)) };
      items.push({ id, targetPath: LOGO, status: same ? 'original-placeholder' : 'isolated-logo-replacement', candidate,
        required: { format: 'WebP', dimensions: expected, reference: 'game/index.html loading image: logo.png', alpha: source.logo.alpha ? 'identical ALPH chunk for changed WebP' : 'no alpha: still VP8 WebP' },
        handling: 'Copy exact bytes to the isolated candidate; no conversion', rollback: { path: LOGO, sha256: sha(original) } });
    } else {
      const info = bytes ? png(bytes, expected) : null;
      candidate = bytes ? { path: replacement, sha256: sha(bytes), ...info } : { path: null, sha256: row.decoded.pngSha256, format: 'PNG', width: expected[0], height: expected[1], verifiedBytes: false };
      items.push({ id, unity: { container: row.container, pathId: String(row.pathId), type: row.type, name: row.name, unityMetadata: row.unityMetadata },
        status: bytes ? 'pending-editor-writeback' : 'original-placeholder', candidate,
        required: { format: 'PNG editor input', dimensions: expected, preserve: ['stable identity', 'original references', 'Sprite rect/crop', 'pivot', 'offset', 'atlas layout', 'existing import settings'], originalAlphaExtrema: row.decoded.alphaExtrema, originalAlphaBounds: row.decoded.alphaBounds },
        handling: 'Editor handoff only; release package is never patched; confirm geometry, alpha and references in the Unity editor',
        rollback: { releaseBytes: 'unchanged', originalWorkPngSha256: row.decoded.pngSha256, editor: 'Restore versioned texture and importer settings, then revalidate references' } });
    }
  }
  return { schema: 1, sourceSha256: baseline.input.sha256, artBaseline: art?.reference ?? null, items };
}
async function audited(root, source, request, review) {
  const result = await plan(root, source, (await json(root, request)).data);
  if (review) need(isDeepStrictEqual((await json(root, review)).data, result), 'Reviewed plan does not match current inputs');
  return result;
}
function populate(source, reviewed, replacement) {
  const files = new Map(source.files);
  if (replacement) files.set(LOGO, replacement);
  const logo = reviewed?.items.find(i => i.id === LOGO);
  if (logo) need(sha(files.get(LOGO)) === logo.candidate.sha256, 'Logo changed after plan generation');
  return files;
}
const compare = (a, b) => need(a.length === b.length && sha(a) === sha(b), 'File bytes differ');
async function checkTree(dir, expected) {
  const found = [];
  const dirs = new Set(['game', 'game/Build']);
  async function scan(base = '') {
    for (const entry of await fs.readdir(path.join(dir, base), { withFileTypes: true })) {
      const key = base ? `${base}/${entry.name}` : entry.name;
      if (entry.isDirectory() && dirs.has(key)) await scan(key);
      else { need(entry.isFile() && expected.has(key), `Unexpected candidate entry: ${key}`); found.push(key); }
    }
  }
  await scan();
  need(found.length === expected.size, 'Candidate missing original files');
  for (const [p, bytes] of expected) {
    try { compare(await read(dir, p), bytes); }
    catch (e) { throw new Error(`${p}: ${e.message}`); }
  }
  return { files: found.length, logoSha256: sha(expected.get(LOGO)) };
}
async function stage(root, out, expected) {
  const dest = await beneath(root, separate(out), 'missing');
  for (let parent = path.dirname(dest); parent !== root; parent = path.dirname(parent)) {
    const entry = await fs.lstat(path.join(parent, 'game', 'index.html')).catch(e => e.code === 'ENOENT' || e.code === 'ENOTDIR' ? null : Promise.reject(e));
    need(!entry, 'Output must not be nested inside another game directory');
  }
  const temporary = await fs.mkdtemp(path.join(path.dirname(dest), '.reskin-stage-'));
  try {
    for (const [p, bytes] of expected) {
      const file = path.join(temporary, p);
      await fs.mkdir(path.dirname(file), {recursive: true});
      await fs.writeFile(file, bytes, {flag: 'wx'});
    }
    const verified = await checkTree(temporary, expected);
    await beneath(root, out, 'missing');
    await fs.rename(temporary, dest);
    return { directory: out, ...verified };
  } finally { await fs.rm(temporary, {recursive: true, force: true}); }
}

const usage = 'node tools/reskin/reskin.mjs <baseline|validate-art|plan|audit|make|verify|rollback> [--root relative-dir] [--art file] [--request file] [--review file] [--out directory]';
export async function run(argv) {
  const [cmd, ...args] = argv;
  if (!cmd || cmd === '--help') return usage;
  const options = {baseline: [], 'validate-art': ['art'], plan: ['request'], audit: ['request', 'review'], make: ['out', 'request?', 'review?'], verify: ['out', 'request?', 'review?'], rollback: ['out']};
  need(own(options, cmd), usage);
  const values = Object.create(null);
  const allowed = ['root', ...options[cmd].map(k => k.replace('?', ''))];
  for (let i = 0; i < args.length; i += 2) {
    const name = args[i].startsWith('--') && args[i].slice(2);
    need(allowed.includes(name) && !own(values, name) && text(args[i + 1]), usage);
    values[name] = args[i + 1];
  }
  for (const k of options[cmd].filter(k => !k.endsWith('?'))) need(own(values, k), `Missing --${k}`);
  need(!values.review || values.request, '--review requires --request');
  const root = values.root && values.root !== '.' ? await beneath(await fs.realpath(process.cwd()), values.root, 'directory') : values.root ? await fs.realpath(process.cwd()) : await fs.realpath(ROOT);
  const source = await sourceState(root);
  if (cmd === 'baseline') return { input: baseline.input, zipBytesVerified: false, verifiedFiles: baseline.files, logo: source.logo };
  if (cmd === 'validate-art') {
    const art = await loadArt(root, values.art);
    return { ...art.reference, validatedRows: art.rows.size, originalImagesVerified: false };
  }
  if (cmd === 'plan' || cmd === 'audit') return audited(root, source, values.request, values.review);
  const reviewed = values.request ? await audited(root, source, values.request, values.review) : null;
  const logo = reviewed?.items.find(i => i.id === LOGO);
  const bytes = logo?.candidate.path ? await read(root, separate(logo.candidate.path)) : null;
  const expected = populate(source, reviewed, bytes);
  if (cmd === 'verify') return { directory: values.out, ...await checkTree(await beneath(root, separate(values.out), 'directory'), expected) };
  return stage(root, values.out, expected);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const value = await run(process.argv.slice(2));
    console.log(typeof value === 'string' ? value : JSON.stringify(value, null, 2));
  } catch (error) {
    console.error(`reskin: ${error.message}`);
    process.exitCode = 1;
  }
}
