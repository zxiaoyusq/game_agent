process.env.PREVIEW_ROOT='evidence/extracted-play';
process.env.CHECK_EVIDENCE='evidence/zip-check';
await import('./check.mjs');
