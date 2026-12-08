const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '../analysis/v232_online_candidate/game');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');

// A fixed-height CTA must keep its cap width independent of its text/width.
for (const name of ['board-error.js', 'tool-lock-dialog.js', 'tutorial-visual-candidate.js']) {
  assert.match(read(name), /border-image:url\("images\/ui-blue-button\.webp"\) 45% 20% fill \/ 45% \d+px stretch/, name);
  assert.doesNotMatch(read(name), /ui-blue-button\.webp"\) center\/100% 100%/, name);
}

// Larger, responsively sized green CTAs keep the original 108:175 cap:height
// ratio, rather than sizing their edge caps from the entire button width.
for (const name of ['result-panel-candidate.js', 'tool-reward-candidate.js']) {
  assert.match(read(name), /border-image-width:45% 62cqh/, name);
  assert.doesNotMatch(read(name), /border-image-width:45% 15%|fill \/ 45% 15%/, name);
}
assert.match(read('home-settings-candidate.js'), /border-image:url\("images\/ui-blue-button\.webp"\) 45% 20% fill \/ 18px stretch/);
console.log('legacy nine-slice CTA artwork and width-independent cap regression PASS');
