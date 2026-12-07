import {cp} from 'node:fs/promises';
// One-time capture in the import workspace, before any Breakwater source changes.
const root='evidence/breakwater-before';
await cp('src',root,{recursive:true,force:false});
await cp('vendor',`${root}/vendor`,{recursive:true,force:false});
