#!/usr/bin/env node
/* Probe: can we execute node tooling from the art stage and copy bytes? */
const fs = require('fs');
const path = require('path');
const root = path.resolve(__dirname, '..');
const src = path.join(root, 'public/assets/art/crop-00-sugarcane.png');
const outDir = path.join(root, 'game/files/assets/art');
fs.mkdirSync(outDir, { recursive: true });
fs.copyFileSync(src, path.join(outDir, 'probe-copy.png'));
const st = fs.statSync(path.join(outDir, 'probe-copy.png'));
console.log('PROBE_OK bytes=' + st.size);
