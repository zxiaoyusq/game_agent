import { TUTORIAL_STRINGS } from './strings_tutorial.js';
import { ROUND_STRINGS } from './strings_rounds.js';
import { EXTRA_STRINGS } from './strings_extra.js';
import { GAME_STRINGS } from './strings_game.js';
import { MORE_LANGUAGES, MORE_STRINGS } from './strings_more.js';
// Textos del juego. Inglés es el idioma de respaldo: si una clave falta en español, se muestra en inglés.
// Las variables van entre llaves: {n}. Para añadir un idioma: una entrada en LANGUAGES y otra en STRINGS.
export const LANGUAGES = [
  ['es', 'Español'],
  ['en', 'English'],
  ...MORE_LANGUAGES,
];

export const STRINGS = {
  en: {
    'game.name': 'DUMMY SMASH ARENA',
    'click.play': 'PLAY',
    'menu.kicker': 'PHYSICS · COMBOS · CHAOS', 'menu.logo': 'LABORATORY', 'menu.resume': 'RESUME', 'menu.settings': 'SETTINGS', 'menu.lobbies': 'LOBBIES', 'menu.quick': 'QUICK MATCH',
    'hub.recommended': 'RECOMMENDED', 'hub.labTitle': 'Laboratory', 'hub.labSub': 'Try EVERY weapon for free', 'hub.next': 'NEXT WEAPON', 'hub.buyNow': 'BUY IT NOW!',
    'hub.arenas': 'ARENAS', 'hub.random': 'Random', 'hub.randomSub': 'jump right in', 'hub.again': 'again',
    'rooms.kicker': 'CHOOSE A MATCH', 'rooms.title': 'LOBBIES', 'rooms.showFilters': 'SHOW FILTERS', 'rooms.hideFilters': 'HIDE FILTERS',
    'rooms.refresh': 'REFRESH', 'rooms.search': 'Search lobby or map', 'rooms.all': 'All', 'rooms.colRoom': 'Lobby', 'rooms.colMap': 'Map',
    'rooms.colMode': 'Mode', 'rooms.colPlayers': 'Players', 'rooms.count': 'Lobbies: {n} of {total}',
    'rooms.back': 'BACK', 'rooms.join': 'JOIN', 'rooms.enter': 'ENTER', 'rooms.empty': 'No lobbies with these filters.',
    'rooms.modeFfa': 'Free for all', 'rooms.modeLab': 'Testing', 'rooms.labRoom': 'Lab (all unlocked)',
    'diff.easy': 'Easy', 'diff.normal': 'Normal', 'diff.hard': 'Hard', 'diff.insane': 'Insane', 'menu.mapNote': 'Pick where to play',
    'menu.tagLab': 'TESTING', 'menu.tagArena': 'ARENA', 'menu.dummies': '5 dummies',
    'mapd.lab': 'Test room with the whole arsenal and 5 still dummies.', 'mapd.bloques': 'Blocks, ramps and a covered room. Free-for-all.',
    'mapd.templo': 'Huge: stepped temple, silos and plateaus.', 'mapd.playa': 'Huge: sand platforms, pools and giant columns.',
    'mapd.tdm': 'Compact arena for quick matches.', 'mapd.torres': 'Tall blocks of the Prototype Map.',
    'mapd.rp': 'Long junkyard, fought in lanes.', 'mapd.cocina': 'Giant kitchen: you are mouse-sized.', 'mapd.scifi': 'Sci-fi outpost with ceilings.',
    'click.sub': 'The mouse is used to aim · P to pause',
    'map.pick': 'Map', 'map.lab': '🧪 Lab', 'map.tdm': 'Arena · TDM', 'map.bloques': 'Arena · Blocks', 'map.templo': 'Arena · Temple', 'map.playa': 'Arena · Beach', 'map.torres': 'Arena · Towers',
    'map.rp': 'Arena · Yard', 'map.cocina': 'Arena · Kitchen', 'map.scifi': 'Arena · Outpost', 'map.este': 'Arena · East',
    'menu.cursorHint': 'Click again to capture the mouse.',
    'pause.settings': 'SETTINGS',
    'settings.title': 'SETTINGS', 'settings.done': 'DONE', 'settings.reset': 'RESET',
    'settings.language': 'Language',
    'set.controls': 'Controls', 'set.mouseSens': 'Mouse sensitivity',
    'set.sound': 'Sound', 'set.sfx': 'Effects', 'set.music': 'Music',
    'help.move': 'Move', 'help.jump': 'Jump', 'help.fire': 'Shoot', 'help.aim': 'Aim',
    'help.slots': 'Weapons', 'help.reload': 'Reload', 'help.pause': 'Pause',
    'help.slide': 'Slide / crouch', 'help.arsenal': 'Arsenal',
    'arsenal.title': 'ARSENAL', 'arsenal.hint': 'Pick a slot to change the weapon.',
    'arsenal.melee': 'MELEE', 'arsenal.ranged': 'RANGED', 'arsenal.control': 'CONTROL', 'arsenal.explosive': 'EXPLOSIVE',
    'death.title': 'ELIMINATED', 'death.by': 'by {name}', 'death.fall': 'splat!',
    'combo.title': 'COMBO', 'homerun.title': 'HOME RUN!', 'homerun.record': 'NEW RECORD', 'homerun.best': 'Best: {m} m',
    'arsenal.mag': 'Magazine', 'arsenal.count': 'Carry', 'arsenal.reload': 'Reload', 'arsenal.head': 'Headshot',
    'arsenal.oneShot': 'ONE-SHOT KILL', 'arsenal.equipped': 'EQUIPPED', 'arsenal.stats': 'STATS',
    'stat.damage': 'Damage', 'stat.rate': 'Rate of fire', 'stat.range': 'Range', 'stat.mobility': 'Mobility',
    'key.space': 'Space', 'key.click': 'Click', 'key.rclick': 'Right click', 'key.slots': '1 2 3 4 · Q · Wheel',
    'weapon.rifle': 'Assault rifle', 'weapon.smg': 'SMG', 'weapon.shotgun': 'Shotgun', 'weapon.sniper': 'Sniper',
    'weapon.pistol': 'Pistol', 'weapon.revolver': 'Revolver', 'weapon.knife': 'Knife', 'weapon.katana': 'Katana',
    'weapon.mazo_sismico': 'Seismic Hammer', 'weapon.bate_home_run': 'Home Run Bat', 'weapon.francotirador_chincheta': 'Thumbtack Sniper',
    'weapon.gancho_boxeo': 'Boxing Hook', 'weapon.pistola_gravedad': 'Gravity Gun', 'weapon.pistola_chicle': 'Bubblegum Gun', 'weapon.canon_viento': 'Wind Cannon',
    'weapon.pistola_portales': 'Portal Gun', 'weapon.granada_agujero_negro': 'Black Hole Grenade',
    'weapon.guante_muelle': 'Spring Glove', 'weapon.sarten_rebote': 'Bounce Pan', 'weapon.minigun_tostadora': 'Toaster Minigun',
    'weapon.lanzalasers_prisma': 'Prism Laser', 'weapon.escopeta_confeti': 'Confetti Shotgun', 'weapon.lanzaglobos': 'Balloon Launcher',
    'weapon.pistola_escala': 'Scale Gun', 'weapon.pistola_cabezona': 'Big Head Gun', 'weapon.pistola_botas_hielo': 'Ice Boots Gun', 'weapon.shurikens': 'Shurikens', 'weapon.granada_gas': 'Toxic Gas Grenade', 'weapon.granada_tiempo': 'Time Grenade', 'weapon.granada_pegamento': 'Glue Grenade', 'weapon.espada_grande': 'Greatsword', 'weapon.tridente': 'Trident', 'weapon.hoja_cinetica': 'Kinetic Blade', 'weapon.rayo_hielo': 'Freeze Ray', 'weapon.bazuca_bolos': 'Bowling Bazooka',
    'weapon.mina_trampolin': 'Trampoline Mine', 'weapon.pato_kamikaze': 'Kamikaze Duck',
  },
  es: {
    'game.name': 'DUMMY SMASH ARENA',
    'click.play': 'JUGAR',
    'menu.kicker': 'FÍSICA · COMBOS · CAOS', 'menu.logo': 'LABORATORIO', 'menu.resume': 'CONTINUAR', 'menu.settings': 'AJUSTES', 'menu.lobbies': 'LOBBYS', 'menu.quick': 'PARTIDA RÁPIDA',
    'hub.recommended': 'RECOMENDADO', 'hub.labTitle': 'Laboratorio', 'hub.labSub': 'Prueba TODAS las armas gratis', 'hub.next': 'PRÓXIMA ARMA', 'hub.buyNow': '¡CÓMPRALA YA!',
    'hub.arenas': 'ARENAS', 'hub.random': 'Aleatoria', 'hub.randomSub': 'entra ya', 'hub.again': 'otra vez',
    'rooms.kicker': 'ELIGE PARTIDA', 'rooms.title': 'LOBBYS', 'rooms.showFilters': 'MOSTRAR FILTROS', 'rooms.hideFilters': 'OCULTAR FILTROS',
    'rooms.refresh': 'ACTUALIZAR', 'rooms.search': 'Buscar lobby o mapa', 'rooms.all': 'Todas', 'rooms.colRoom': 'Lobby', 'rooms.colMap': 'Mapa',
    'rooms.colMode': 'Modo', 'rooms.colPlayers': 'Jugadores', 'rooms.count': 'Lobbys: {n} de {total}',
    'rooms.back': 'VOLVER', 'rooms.join': 'ENTRAR', 'rooms.enter': 'ENTRAR', 'rooms.empty': 'No hay lobbys con estos filtros.',
    'rooms.modeFfa': 'Todos contra todos', 'rooms.modeLab': 'Pruebas', 'rooms.labRoom': 'Laboratorio (todo desbloqueado)',
    'diff.easy': 'Fácil', 'diff.normal': 'Normal', 'diff.hard': 'Difícil', 'diff.insane': 'Locura', 'menu.mapNote': 'Elige dónde jugar',
    'menu.tagLab': 'PRUEBAS', 'menu.tagArena': 'ARENA', 'menu.dummies': '5 muñecos',
    'mapd.lab': 'Sala de pruebas con todo el arsenal y 5 muñecos quietos.', 'mapd.bloques': 'Bloques, rampas y una sala cubierta. Todos contra todos.',
    'mapd.templo': 'Enorme: templo escalonado, silos y mesetas.', 'mapd.playa': 'Enorme: plataformas de arena, piscinas y columnas gigantes.',
    'mapd.tdm': 'Arena compacta para partidas rápidas.', 'mapd.torres': 'Bloques altos del Prototype Map.',
    'mapd.rp': 'Desguace alargado, se pelea por carriles.', 'mapd.cocina': 'Cocina gigante: eres del tamaño de un ratón.', 'mapd.scifi': 'Puesto avanzado de ciencia ficción con techo.',
    'click.sub': 'El ratón se usa para apuntar · P para pausar',
    'map.pick': 'Mapa', 'map.lab': '🧪 Laboratorio', 'map.tdm': 'Arena · TDM', 'map.bloques': 'Arena · Bloques', 'map.templo': 'Arena · Templo', 'map.playa': 'Arena · Playa', 'map.torres': 'Arena · Torres',
    'map.rp': 'Arena · Desguace', 'map.cocina': 'Arena · Cocina', 'map.scifi': 'Arena · Puesto', 'map.este': 'Arena · Este',
    'menu.cursorHint': 'Haz clic otra vez para capturar el ratón.',
    'pause.settings': 'CONFIGURACIÓN',
    'settings.title': 'CONFIGURACIÓN', 'settings.done': 'LISTO', 'settings.reset': 'RESTABLECER',
    'settings.language': 'Idioma',
    'set.controls': 'Controles', 'set.mouseSens': 'Sensibilidad del ratón',
    'set.sound': 'Sonido', 'set.sfx': 'Efectos', 'set.music': 'Música',
    'help.move': 'Moverse', 'help.jump': 'Saltar', 'help.fire': 'Disparar', 'help.aim': 'Apuntar',
    'help.slots': 'Armas', 'help.reload': 'Recargar', 'help.pause': 'Pausa',
    'help.slide': 'Deslizarse / agacharse', 'help.arsenal': 'Arsenal',
    'arsenal.title': 'ARSENAL', 'arsenal.hint': 'Elige un apartado para cambiar el arma.',
    'arsenal.melee': 'CUERPO A CUERPO', 'arsenal.ranged': 'A DISTANCIA', 'arsenal.control': 'CONTROL', 'arsenal.explosive': 'EXPLOSIVAS',
    'death.title': 'ELIMINADO', 'death.by': 'por {name}', 'death.fall': '¡splash!',
    'combo.title': 'COMBO', 'homerun.title': '¡HOME RUN!', 'homerun.record': 'NUEVO RÉCORD', 'homerun.best': 'Récord: {m} m',
    'arsenal.mag': 'Cargador', 'arsenal.count': 'Llevas', 'arsenal.reload': 'Recarga', 'arsenal.head': 'Cabeza',
    'arsenal.oneShot': 'MATA DE UN TIRO', 'arsenal.equipped': 'EQUIPADA', 'arsenal.stats': 'ESTADÍSTICAS',
    'stat.damage': 'Daño', 'stat.rate': 'Cadencia', 'stat.range': 'Alcance', 'stat.mobility': 'Movilidad',
    'key.space': 'Espacio', 'key.click': 'Clic', 'key.rclick': 'Clic der.', 'key.slots': '1 2 3 4 · Q · Rueda',
    'weapon.rifle': 'Rifle de asalto', 'weapon.smg': 'Subfusil', 'weapon.shotgun': 'Escopeta', 'weapon.sniper': 'Francotirador',
    'weapon.pistol': 'Pistola', 'weapon.revolver': 'Revólver', 'weapon.knife': 'Cuchillo', 'weapon.katana': 'Katana',
    'weapon.mazo_sismico': 'Mazo Sísmico', 'weapon.bate_home_run': 'Bate Home Run', 'weapon.francotirador_chincheta': 'Francotirador Chincheta',
    'weapon.gancho_boxeo': 'Gancho de Boxeo', 'weapon.pistola_gravedad': 'Pistola de Gravedad', 'weapon.pistola_chicle': 'Pistola de Chicle', 'weapon.canon_viento': 'Cañón de Viento',
    'weapon.pistola_portales': 'Pistola de Portales', 'weapon.granada_agujero_negro': 'Granada Agujero Negro',
    'weapon.guante_muelle': 'Guante Muelle', 'weapon.sarten_rebote': 'Sartén Rebote', 'weapon.minigun_tostadora': 'Minigun Tostadora',
    'weapon.lanzalasers_prisma': 'Lanzalásers Prisma', 'weapon.escopeta_confeti': 'Escopeta Confeti', 'weapon.lanzaglobos': 'Lanzaglobos',
    'weapon.pistola_escala': 'Pistola de Escala', 'weapon.pistola_cabezona': 'Pistola Cabezona', 'weapon.pistola_botas_hielo': 'Pistola Botas de Hielo', 'weapon.shurikens': 'Shurikens', 'weapon.granada_gas': 'Granada de Gas Tóxico', 'weapon.granada_tiempo': 'Granada del Tiempo', 'weapon.granada_pegamento': 'Granada Pegamento', 'weapon.espada_grande': 'Espada Grande', 'weapon.tridente': 'Tridente', 'weapon.hoja_cinetica': 'Hoja Cinética', 'weapon.rayo_hielo': 'Rayo Hielo', 'weapon.bazuca_bolos': 'Bazuca de Bolos',
    'weapon.mina_trampolin': 'Mina Trampolín', 'weapon.pato_kamikaze': 'Pato Kamikaze',
  },
  ...MORE_STRINGS,
};

// Textos de juego (carteles, racha, desafío...) en los 10 idiomas
for (const [lang, dict] of Object.entries(GAME_STRINGS)) STRINGS[lang] = { ...dict, ...STRINGS[lang] };

// Aviso de girar el móvil
const ROTATE = { es: 'Gira el móvil para jugar', en: 'Rotate your phone to play', pt: 'Gire o celular para jogar', fr: 'Tourne ton téléphone pour jouer', de: 'Dreh dein Handy zum Spielen',
  it: 'Ruota il telefono per giocare', ru: 'Поверни телефон, чтобы играть', tr: 'Oynamak için telefonu çevir', pl: 'Obróć telefon, aby grać', ja: '横向きにしてプレイ' };
for (const [lang, txt] of Object.entries(ROTATE)) if (STRINGS[lang]) STRINGS[lang]['touch.rotate'] = txt;

// Nombres de armas en los idiomas nuevos, combos, interruptor del Laboratorio y nombre de los muñecos
for (const [lang, dict] of Object.entries(EXTRA_STRINGS)) STRINGS[lang] = { ...dict, ...STRINGS[lang] };

// Rondas, Arsenal en partida y tutorial
for (const [lang, dict] of Object.entries(ROUND_STRINGS)) STRINGS[lang] = { ...dict, ...STRINGS[lang] };
for (const [lang, dict] of Object.entries(TUTORIAL_STRINGS)) STRINGS[lang] = { ...dict, ...STRINGS[lang] };
