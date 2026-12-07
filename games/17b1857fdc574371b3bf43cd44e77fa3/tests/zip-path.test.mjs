import test from 'node:test';
import assert from 'node:assert/strict';
import {posix,win32} from 'node:path';
import {zipEntry,zipKey} from '../tools/zip-path.mjs';

for(const [paths,base,dst] of [[win32,'C:\\candidate\\extract','C:\\candidate\\extract\\vendor\\three.module.js'],[posix,'/candidate/extract','/candidate/extract/vendor/three.module.js']]){
  test(`portable ZIP entries (${paths.sep})`,()=>{
    const seen=new Set();
    assert.equal(zipEntry(base,'vendor/three.module.js',seen,paths),dst);
    assert.throws(()=>zipEntry(base,'vendor/three.module.js',seen,paths),/Duplicate/);
    assert.throws(()=>zipEntry(base,'VENDOR/three.module.js',seen,paths),/Duplicate/);
    for(const key of ['../escape','/escape','a/../../escape','a\\..\\b','C:/b','//host/share/b','a//b','a/./b','a/b/','name:stream','aux.js','a/b.','a/b\0'])assert.throws(()=>zipEntry(base,key,seen,paths),/Invalid/,key);
  });
}
test('Windows paths encode as standard ZIP member paths',()=>assert.equal(zipKey('vendor\\three.module.js'),'vendor/three.module.js'));
