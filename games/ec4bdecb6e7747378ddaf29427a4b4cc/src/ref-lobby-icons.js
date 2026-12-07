// Original, hand-drawn 32 × 32 UI glyphs. No external image or font.
const art = {
  trophy:'<path fill="#ffcc43" d="M5 5h22v5c0 6-3 9-8 10l-1 5h5v4H9v-4h5l-1-5C8 19 5 16 5 10Z"/><path fill="none" stroke="#ffcc43" stroke-width="3" d="M7 8H2v4c0 4 4 5 7 5m16-9h5v4c0 4-4 5-7 5"/><path fill="#fff391" d="M9 7h4v8l-3-2Z"/>',
  coin:'<circle cx="16" cy="16" r="12" fill="#fdb838" stroke="#ffe888" stroke-width="3"/><path fill="#fff1a1" d="m16 8 5 8-5 8-5-8Z"/>',
  gear:'<path fill="currentColor" fill-rule="evenodd" d="m13 2 6 0 1 4 3 1 4-1 3 5-3 3v4l3 3-3 5-4-1-3 1-1 4h-6l-1-4-3-1-4 1-3-5 3-3v-4l-3-3 3-5 4 1 3-1ZM16 10a6 6 0 1 0 0 12 6 6 0 1 0 0-12Z"/>',
  case:'<path stroke="currentColor" stroke-width="3" fill="none" d="M11 9V5h10v4"/><rect fill="currentColor" x="3" y="9" width="26" height="19" rx="3"/><path stroke="#42658a" stroke-width="2" d="M3 17h26m-13-1v5"/>',
  shop:'<path fill="currentColor" d="M5 14h22v15H5Z M6 4h20l5 8H1Z"/><path fill="#44698b" d="M9 18h6v11H9Zm10 0h5v5h-5Z"/>',
  blaster:'<path fill="#8148d9" d="m9 16 12 2-3 12-8-3 3-7Z"/><path fill="#ffd837" d="M2 9h22l6 4v6H2Z"/><path fill="#6b49c3" d="M2 8h5v13H2Zm21 0h5v12h-5Z"/><path stroke="#fff297" stroke-width="2" d="M9 12h12"/>',
  arrow:'<path fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" d="M14 7 5 16l9 9M6 16h21"/>',
  lock:'<path fill="none" stroke="currentColor" stroke-width="3" d="M10 14V9a6 6 0 0 1 12 0v5"/><rect x="5" y="12" width="22" height="17" rx="4" fill="currentColor"/><path stroke="#3e4d60" stroke-width="3" d="M16 18v6"/>',
  target:'<circle cx="16" cy="16" r="10" fill="none" stroke="currentColor" stroke-width="2"/><path stroke="currentColor" stroke-width="2.5" d="M16 1v10m0 10v10M1 16h10m10 0h10"/><circle cx="16" cy="16" r="2.4" fill="currentColor"/>',
  splash:'<path fill="currentColor" d="M13 9C10 7 8 4 10 2s5 3 6 7c2 1 4 1 6-2 6-6 8 1 3 5-2 2-3 4 2 4 5 0 5 7 0 7-4 0-6-4-8-1s2 6-2 8-5-2-5-7c-1-3-4-2-7-1-6 1-5-5 0-5 4 0 5-2 2-4S2 8 5 6c2-1 4 3 8 3Z"/>',
  crown:'<path fill="#ffc333" stroke="#9b4c0c" stroke-width="1.3" stroke-linejoin="round" d="m2 9 7 6 7-10 7 10 7-6-4 17H6Z"/><path stroke="#fff085" stroke-width="2" d="M7 23h18"/><circle fill="#fff09a" cx="16" cy="17" r="2"/>'
};
export const glyph = name => `<svg viewBox="0 0 32 32" aria-hidden="true" focusable="false">${art[name]}</svg>`;
