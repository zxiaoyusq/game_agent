import { STRINGS, LANGUAGES } from './strings.js';
import { Storage } from '../storage.js';

// Idioma del juego: el guardado; si no hay, inglés.
const KEY = 'lab.lang';
const SUPPORTED = LANGUAGES.map(([id]) => id);

export const languages = LANGUAGES;

// Por defecto, inglés (el jugador lo cambia en Ajustes y queda guardado)
function detectLang() {
  return 'en';
}

// Se lee del guardado una sola vez (t() se llama muchas veces por frame)
let cachedLang = null;
export function currentLang() {
  if (!cachedLang) {
    const saved = Storage.get(KEY);
    cachedLang = SUPPORTED.includes(saved) ? saved : detectLang();
  }
  return cachedLang;
}

// Traduce una clave; las variables van entre llaves: {n}
export function t(key, vars) {
  const dict = STRINGS[currentLang()] ?? STRINGS.en;
  const raw = dict[key] ?? STRINGS.en[key] ?? key;
  return vars ? raw.replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? '')) : raw;
}

export const weaponName = (id) => t(`weapon.${id}`);

const listeners = [];
export function onLangChange(fn) {
  listeners.push(fn);
}

// Cambia el idioma al momento (sin recargar): se repintan los textos con data-i18n y se avisa a quien escuche
export function setLang(id) {
  if (!SUPPORTED.includes(id) || id === cachedLang) return;
  cachedLang = id;
  Storage.set(KEY, id);
  applyI18n();
  for (const fn of listeners) fn(id);
}

// Rellena los elementos con data-i18n (texto)
export function applyI18n(root = document) {
  document.documentElement.lang = currentLang();
  root.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
}
