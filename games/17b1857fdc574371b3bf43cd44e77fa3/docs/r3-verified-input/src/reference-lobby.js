import {createStage} from './ref-lobby-stage.js';
import {normalizeVictory} from './ref-lobby-result.js';
import {glyph} from './ref-lobby-icons.js';
import {requestLobbyMatch} from './lobby-match.js';

const $ = id => document.getElementById(id);
const app = $('ref-lobby'), canvas = $('lobby-stage');
const views = {lobby: $('lobby'), select: $('select'), victory: $('victory')};
for (const icon of app.querySelectorAll('[data-icon]')) icon.innerHTML = glyph(icon.dataset.icon);
let stage;
try { stage = createStage(canvas); }
catch { canvas.hidden = true; $('stage-error').hidden = false; }

function show(name, data, labels, focus) {
  app.dataset.view = name;
  if (data) app.dataset.team = data.team;
  else delete app.dataset.team;
  for (const [key,node] of Object.entries(views)) node.hidden = key !== name;
  stage?.show(name,data,labels);
  $(focus)?.focus({preventScroll:true});
}

/** Called by a future match adapter with a real immutable match result. Never grants rewards. */
export function renderVictory(payload) {
  const data = normalizeVictory(payload, location.href);
  const labels = data.players.map(player => {
    const label = document.createElement('div');
    label.className = 'player-label';
    const isTop = player.id === data.topPlayerId;
    if (isTop) {
      const crown = document.createElement('span');
      crown.className = 'crown';
      crown.setAttribute('role','img');
      crown.setAttribute('aria-label','Top player');
      crown.innerHTML = glyph('crown');
      label.append(crown);
    }
    const name = document.createElement('b');
    name.textContent = player.name;
    name.title = player.name;
    label.append(name);
    return label;
  });
  $('roster').replaceChildren(...labels);
  $('trophy-delta').textContent = data.trophyLabel;
  $('next').setAttribute('href',data.returnHref);
  show('victory',data,labels,'victory-title');
}

$('battle').addEventListener('click', () => show('select',null,[],'back'));
$('back').addEventListener('click', () => show('lobby',null,[],'battle'));
$('team-brawl').addEventListener('click', event => {
  if(app.dataset.view!=='select'||!event.isTrusted)return;
  if(!requestLobbyMatch(event))$('legacy-note').textContent='Tab storage unavailable. Open the original mode selector to play.';
});
// A browser Back from the handoff restores the lobby, not a pending launch.
window.addEventListener('pageshow', event => {if(event.persisted)show('lobby',null,[],'battle');});
app.addEventListener('keydown', e => { if(e.key==='Escape' && app.dataset.view==='select') $('back').click(); });
show('lobby');
