import { Storage } from './storage.js';
import { SETTINGS } from '../core/config.js';

const KEY = 'lab.settings';
const BASE_MOUSE = SETTINGS.mouseSensitivity;

export const DEFAULT_SETTINGS = {
  mouseSens: 1, // multiplicador sobre la sensibilidad base
  sfx: 1,
  music: 0.35,
};

// Ajustes del jugador: se aplican al momento (avisando a quien escuche) y se guardan con save()
export const Settings = {
  values: { ...DEFAULT_SETTINGS, ...(Storage.getJSON(KEY) ?? {}) },
  listeners: [],
  dirty: false,

  get(key) {
    return this.values[key];
  },

  set(key, value) {
    this.values[key] = value;
    this.dirty = true;
    this.apply();
    for (const fn of this.listeners) fn(key, value);
  },

  // Guarda solo si algo cambió (se llama al cerrar los ajustes)
  save() {
    if (!this.dirty) return;
    this.dirty = false;
    Storage.setJSON(KEY, this.values);
  },

  reset() {
    this.values = { ...DEFAULT_SETTINGS };
    this.dirty = true;
    this.apply();
    for (const fn of this.listeners) fn(null, null);
  },

  onChange(fn) {
    this.listeners.push(fn);
  },

  // Vuelca los valores en la configuración que usa el juego
  apply() {
    SETTINGS.mouseSensitivity = BASE_MOUSE * this.values.mouseSens;
  },
};

Settings.apply();
