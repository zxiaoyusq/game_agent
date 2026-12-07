import assert from 'node:assert/strict';
import path from 'node:path';

export const zipKey=p=>p.replaceAll('\\','/');
export function zipEntry(root,key,seen,paths=path){
  // ZIP paths are always forward slash. Reject ambiguous Windows aliases/streams
  // even on POSIX so the same archive is safe to extract with either flavor.
  const parts=key.split('/');
  assert(parts.every(p=>p&&p!=='.'&&p!=='..'&&!/[\\:<>"|?*\u0000-\u001f]|[. ]$/u.test(p)&&!/^(?:con|prn|aux|nul|(?:com|lpt)[1-9¹²³])(?:\.|$)/iu.test(p)),`Invalid ZIP entry: ${key}`);
  const base=paths.resolve(root),dst=paths.resolve(base,...parts),rel=paths.relative(base,dst);
  assert(rel&&rel!=='..'&&!rel.startsWith(`..${paths.sep}`)&&!paths.isAbsolute(rel),`ZIP entry escaped root: ${key}`);
  const identity=key.toLowerCase();assert(!seen.has(identity),`Duplicate ZIP entry: ${key}`);seen.add(identity);
  return dst;
}
