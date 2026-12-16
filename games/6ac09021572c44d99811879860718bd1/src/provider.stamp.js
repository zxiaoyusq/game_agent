// Superseded stamp: the shipped in-game provider is patches/provider.js.txt, which follows the
// shell's published capability snapshot instead of reading the host SDK directly.
export const PATCH_SOURCE = "patches/provider.js.txt";
export const provider = null;
export const request = () => Promise.resolve(false);
