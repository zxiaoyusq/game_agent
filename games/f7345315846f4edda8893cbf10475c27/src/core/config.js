// Constantes del juego (extraídas de Rivals Shooter). Unidades: metros, segundos y radianes.

// Sensibilidad efectiva del ratón: la recalcula Settings.apply() (base × multiplicador del menú)
export const SETTINGS = {
  mouseSensitivity: 0.0022, // radianes por píxel
};

// Tamaño de todos los personajes (y del jugador) respecto al modelo base de 1,8 m
export const SIZE = 1.2;

// Movimiento en primera persona (aceleración estilo Quake/Source, como en Rivals)
export const MOVE = {
  walkSpeed: 7,
  sprintSpeed: 9.5, // se corre siempre (como en Rivals)
  crouchSpeed: 3.6,
  maxHorizontalSpeed: 18,

  groundAccel: 11,
  friction: 7,
  stopSpeed: 3,
  airAccel: 2.5,
  airWishSpeed: 7,

  gravity: 26,
  jumpSpeed: 8.8,
  coyoteTime: 0.1,
  jumpBuffer: 0.12,

  // Deslizarse (Shift o C corriendo)
  slideMinSpeed: 6,
  slideBoost: 4.5,
  slideMaxBoostSpeed: 13.5,
  slideFriction: 0.9,
  slideSteer: 1.5,
  slideMaxTime: 1.0,
  slideEndSpeed: 4,
  slideCooldown: 0.8,

  // Cuerpo del jugador (escalado con SIZE)
  radius: 0.35 * SIZE,
  standHeight: 1.8 * SIZE,
  crouchHeight: 1.1 * SIZE,
  standEye: 1.62 * SIZE,
  crouchEye: 0.98 * SIZE,
  slideEye: 0.82 * SIZE,

  groundNormalY: 0.55, // superficies más planas que ~56° cuentan como suelo
  snapDistance: 0.35 * SIZE,
  stepHeight: 0.4, // bordes más bajos que esto se suben andando (alfombras, tablas, escalones)
  physicsSteps: 4,
};

export const CAMERA = {
  baseFov: 80,
  speedFovBoost: 9,
  fovMaxSpeed: 13.5, // velocidad a la que el FOV dinámico llega al máximo
  near: 0.1,
  far: 300,
};

// Estilo visual minimalista (tema y paleta del mapa "arena" de Rivals)
export const THEME = {
  sky: '#6fb4ff', fog: '#cfe4f7', fogNear: 70, fogFar: 160,
  hemiSky: '#e4f0ff', hemiGround: '#a7adb8', hemiIntensity: 1.9,
  sun: '#fff0d6', sunIntensity: 2.3,
};

export const PALETTE = {
  floor: '#c4ccd7', wall: '#a9b4c2', neutral: '#eef1f5', neutralDark: '#a7b3c2',
  platform: '#9fb0c4', ramp: '#c9d2dc', blue: '#4a86ff', orange: '#ff7a2f', yellow: '#ffc93c', green: '#4fcf86',
};

// Móvil en vertical: el FOV de three.js es vertical, así que con la pantalla estrecha se vería todo con zoom.
// Se abre el FOV vertical para que el horizontal quede en ~85 % del de horizontal (sin efecto en apaisado).
export function fitFov(v, aspect = window.innerWidth / window.innerHeight) {
  if (aspect >= 1) return v;
  const h = (v * 0.85 * Math.PI) / 360;
  return Math.max(v, (Math.atan(Math.tan(h) / aspect) * 360) / Math.PI);
}
