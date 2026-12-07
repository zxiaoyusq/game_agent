import {readFile,readdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {makeZip} from '../scripts/pack.mjs';

export async function deliverLaunch(suites){
 const dir='evidence/launch-compare';
 const large=(await readdir(dir)).filter(p=>/\.png$/.test(p)).sort().map(p=>`${dir}/${p}`);
 const overview=large.filter(p=>/-(01-idle|06-hit)\.png$/.test(p));
 assert.equal(large.length,42);assert.equal(overview.length,12);
 const {play,source}=JSON.parse(await readFile('evidence/package.json','utf8'));
 const reports=['workflow/code.md','evidence/build.json','evidence/package.json','evidence/launch-hashes.json',`${dir}/report.json`,'evidence/r1-after/report.json','evidence/r1-regression.json','evidence/opening/report.json','evidence/pontoon-recovery/report.json','evidence/pontoon-comparison.json','evidence/launch-test.log','evidence/launch-check.log','evidence/launch-suites.json'];
 const path='releases/color-war-r1-launch-review.zip';
 let timeline='all 42 actual PNGs';
 let review=await makeZip(path,[play.path,source.path,...reports,...large]);
 let frames;
 if(review.bytes>10_000_000){
  timeline='12 opening and first-hit PNGs in review; full timeline in separate archive';
  review=await makeZip(path,[play.path,source.path,...reports,...overview]);
  frames=await Promise.all([960,390,360].map(w=>makeZip(`releases/color-war-r1-launch-frames-${w}.zip`,[`${dir}/report.json`,...large.filter(p=>p.startsWith(`${dir}/${w}x`))])));
  assert(frames.every(f=>f.bytes<=10_000_000));
 }
 assert(review.bytes<=10_000_000);assert(play.bytes<=10_000_000);
 const summary=({path,bytes,sha256})=>({path,bytes,sha256});
 const manifest={publishing:false,suites,timeline,review:summary(review),play:summary(play),source:summary(source),...(frames?{frames:frames.map(summary)}:{})};
 await writeFile('releases/color-war-r1-launch-manifest.json',JSON.stringify(manifest,null,2)+'\n');
 console.log(JSON.stringify(manifest));
}
