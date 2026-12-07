import { createHash } from 'node:crypto';
import { inflateSync } from 'node:zlib';

export const sha = (data) => createHash('sha256').update(data).digest('hex');
export function need(ok, message) { if (!ok) throw new Error(message); }

export function webp(data) {
  const str = (a, b) => data.toString('latin1', a, b);
  need(data.length >= 20 && str(0, 4) === 'RIFF' && str(8, 12) === 'WEBP'
    && data.readUInt32LE(4) === data.length - 8, 'Expected complete RIFF/WebP');
  const chunks = new Map();
  for (let i = 12; i < data.length;) {
    need(i + 8 <= data.length, 'Truncated WebP chunk header');
    const name = str(i, i + 4), n = data.readUInt32LE(i + 4), end = i + 8 + n;
    need(end + (n % 2) <= data.length && (!(n % 2) || data[end] === 0), 'Invalid WebP chunk size/padding');
    need(['VP8X', 'ICCP', 'ALPH', 'VP8 ', 'VP8L', 'EXIF', 'XMP '].includes(name) && !chunks.has(name), `Unsupported/duplicate WebP chunk: ${name}`);
    chunks.set(name, data.subarray(i + 8, end));
    i = end + (n % 2);
  }
  const keys = [...chunks.keys()], ext = chunks.get('VP8X'), lossy = chunks.get('VP8 '), lossless = chunks.get('VP8L'), alpha = chunks.get('ALPH');
  need(Boolean(lossy) !== Boolean(lossless), 'WebP needs exactly one still image');
  let width, height, hasAlpha = Boolean(alpha);
  if (lossy) {
    need(lossy.length > 10 && (lossy[0] & 1) === 0 && lossy.subarray(3, 6).equals(Buffer.from([157, 1, 42]))
      && (lossy.readUIntLE(0, 3) >>> 5) > 0 && (lossy.readUIntLE(0, 3) >>> 5) + 10 <= lossy.length, 'Invalid VP8 frame header');
    width = lossy.readUInt16LE(6) & 0x3fff;
    height = lossy.readUInt16LE(8) & 0x3fff;
  } else {
    need(lossless.length > 5 && lossless[0] === 0x2f && !alpha, 'Invalid VP8L frame header');
    const bits = lossless.readUInt32LE(1);
    need(bits >>> 29 === 0, 'Unsupported VP8L version');
    width = (bits & 0x3fff) + 1;
    height = ((bits >>> 14) & 0x3fff) + 1;
    hasAlpha = Boolean(bits & 0x10000000);
  }
  need(width > 0 && height > 0, 'Invalid WebP dimensions');
  const image = lossy ? 'VP8 ' : 'VP8L';
  if (ext) {
    need(ext.length === 10 && (ext[0] & 0xc3) === 0 && ext.readUIntLE(1, 3) === 0, 'Invalid/animated VP8X');
    need(ext.readUIntLE(4, 3) + 1 === width && ext.readUIntLE(7, 3) + 1 === height, 'WebP canvas/frame mismatch');
    for (const [flag, present] of [[0x10, hasAlpha], [0x20, chunks.has('ICCP')], [8, chunks.has('EXIF')], [4, chunks.has('XMP ')]]) {
      need(Boolean(ext[0] & flag) === present, 'WebP feature flags/chunks mismatch');
    }
    const ordered = ['VP8X', 'ICCP', 'ALPH', image, 'EXIF', 'XMP '].filter(k => chunks.has(k));
    need(ordered.every((k, i) => keys[i] === k), 'Unsupported WebP chunk order');
  } else need(keys.length === 1 && keys[0] === image, 'Non-simple WebP requires VP8X');
  if (alpha) {
    need(alpha.length > 1 && (alpha[0] & 0xc0) === 0 && (alpha[0] & 3) <= 1 && ((alpha[0] >>> 4) & 3) <= 1,
      'Invalid WebP ALPH header');
    if ((alpha[0] & 3) === 0) need(alpha.length === 1 + width * height, 'Invalid raw WebP alpha size');
  }
  return { format: 'WebP', width, height, encoding: image.trim(), alpha: hasAlpha,
    alphaChunkSha256: alpha ? sha(alpha) : null };
}

const pngMagic = Buffer.from('89504e470d0a1a0a', 'hex');
const crcTable = Array.from({length: 256}, (_, i) => {
  for (let bit = 0; bit < 8; bit++) i = (i >>> 1) ^ (i & 1 ? 0xedb88320 : 0);
  return i >>> 0;
});
function crc(data) {
  let c = 0xffffffff;
  for (const byte of data) c = (c >>> 8) ^ crcTable[(c ^ byte) & 255];
  return (c ^ 0xffffffff) >>> 0;
}

// Editor handoff accepts ordinary non-interlaced, 8-bit PNG; no conversion.
export function png(data, dimensions) {
  need(data.subarray(0, 8).equals(pngMagic), 'Expected PNG for Unity editor handoff');
  let info, end = false, closedIdat = false, palette = 0, transparent = false;
  const idat = [];
  for (let i = 8; i < data.length;) {
    need(i + 12 <= data.length, 'Truncated PNG chunk header');
    const n = data.readUInt32BE(i), next = i + 12 + n, name = data.toString('latin1', i + 4, i + 8);
    need(next <= data.length && crc(data.subarray(i + 4, next - 4)) === data.readUInt32BE(next - 4), 'Invalid PNG chunk size/CRC');
    const body = data.subarray(i + 8, next - 4);
    if (!info || name === 'IHDR') {
      need(i === 8 && name === 'IHDR' && n === 13 && body[8] === 8 && body[10] === 0 && body[11] === 0 && body[12] === 0, 'Expected non-interlaced 8-bit PNG');
      const width = body.readUInt32BE(0), height = body.readUInt32BE(4), color = body[9];
      need(width > 0 && height > 0 && width === dimensions[0] && height === dimensions[1], 'PNG dimensions differ from baseline');
      need([0, 2, 3, 4, 6].includes(color), 'Unsupported PNG color type');
      info = { format: 'PNG', width, height, color };
    } else if (name === 'IDAT') {
      need(!closedIdat && (info.color !== 3 || palette > 0), 'Misplaced PNG IDAT or missing palette');
      idat.push(body);
    } else {
      if (idat.length) closedIdat = true;
      if (name === 'IEND') {
        need(n === 0 && next === data.length && idat.length > 0, 'Invalid PNG end');
        end = true;
      } else if (name === 'PLTE') {
        need(!palette && !transparent && !closedIdat && ![0, 4].includes(info.color) && n >= 3 && n <= 768 && n % 3 === 0, 'Invalid PNG palette');
        palette = n / 3;
      } else if (name === 'tRNS') {
        const valid = info.color === 0 ? n === 2 : info.color === 2 ? n === 6 : info.color === 3 && n > 0 && n <= palette;
        need(!transparent && !closedIdat && valid, 'Invalid PNG transparency chunk');
        transparent = true;
      } else need(/^[a-z][A-Za-z][A-Z][A-Za-z]$/.test(name) && !['acTL', 'fcTL', 'fdAT'].includes(name), 'Unsupported PNG chunk');
    }
    i = next;
  }
  need(end, 'Missing PNG end');
  const stride = 1 + ({0: 1, 2: 3, 3: 1, 4: 2, 6: 4}[info.color]) * info.width;
  const bytes = stride * info.height;
  need(bytes <= 128 * 1024 * 1024, 'PNG inflated size exceeds tool limit');
  const packed = Buffer.concat(idat);
  const { buffer: scan, engine } = inflateSync(packed, { maxOutputLength: bytes, info: true });
  need(scan.length === bytes && engine.bytesWritten === packed.length, 'Invalid PNG scanline length');
  for (let i = 0; i < bytes; i += stride) need(scan[i] <= 4, 'Invalid PNG scanline filter');
  return { ...info, alpha: transparent || [4, 6].includes(info.color) };
}
