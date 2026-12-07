// Static donor checks. Run independently: node --test workflow/check-crop-mesh-donors.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import {makeCropDonor} from './crop-mesh-donors.mjs';
for (const slot of [1,4,5,8,10]) for (const state of ['young','mature','cargo','stubble']) {
    test(`slot ${slot} ${state}`, () => {
        const {positions,normals,colors,indices}=makeCropDonor(slot,state);
        const n=positions.length/3, triangles=indices.length/3;
        assert.ok(Number.isInteger(n) && Number.isInteger(triangles) && n>0);
        assert.equal(normals.length,3*n);
        assert.equal(colors.length,4*n);
        assert.ok([positions,normals,colors].every(a=>a.every(Number.isFinite)));
        assert.ok(indices.every(i=>Number.isInteger(i)&&i>=0&&i<n));
        assert.ok(colors.every(v=>v>=0&&v<=1));
        for(let i=0;i<normals.length;i+=3) assert.ok(Math.abs(Math.hypot(...normals.slice(i,i+3))-1)<1e-6);
        assert.ok(triangles <= (state==='cargo'?80:state==='mature'?360:72));
        const ys=positions.filter((_,i)=>i%3===1);
        if(state==='cargo') assert.ok(Math.min(...ys)>-.2 && Math.max(...ys)<.22);
        if(state==='mature') assert.ok(Math.max(...ys)>.45);
    });
}
