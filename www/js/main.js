// Universal Beasts — app shell: menus, Discord login, username, locker/shop, offline & online play.
import {Renderer} from './render.js';
import {readInput, setupTouch, isTouch} from './input.js';
import {api, serverBase, isNative, getToken, setToken, captureTokenFromUrl, onDeepLinkLogin, loginWithDiscord, Online} from './net.js';
import {Match, DT, ARENAS} from '../shared/sim.js';
import {COLORS, HATS, DEFAULT_OWNED, DEFAULT_EQUIPPED, colorOf, itemById} from '../shared/items.js';

const $ = id => document.getElementById(id);
const show = (id, v = true) => $(id).classList.toggle('hidden', !v);

/* ------------------------------------------------------------ state */
const S = {
  mode: 'menu',            // menu | offline | online
  profile: null,           // server profile when logged in
  discordEnabled: false,
  local: JSON.parse(localStorage.getItem('ub_local') || 'null') || {equipped: {...DEFAULT_EQUIPPED}},
  match: null, online: null, meId: null, events: [],
};
const equipped = () => S.profile ? S.profile.equipped : S.local.equipped;
const owned = () => S.profile ? S.profile.owned : DEFAULT_OWNED;

/* ------------------------------------------------------------ audio */
let AC = null;
function audio() { if (!AC) try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch {} if (AC && AC.state === 'suspended') AC.resume(); }
addEventListener('pointerdown', audio, {once: false}); addEventListener('keydown', audio);
function sfx(f, dur, type = 'square', vol = .1, slide = 0, delay = 0) {
  if (!AC) return; const t = AC.currentTime + delay, o = AC.createOscillator(), g = AC.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t); if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, f * slide), t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur); o.connect(g).connect(AC.destination); o.start(t); o.stop(t + dur);
}
const buzz = ms => { if (navigator.vibrate) try { navigator.vibrate(ms); } catch {} };

/* ------------------------------------------------------------ renderer */
const R = new Renderer($('c'));
let ready = false;
R.load().then(() => { ready = true; startDemo(); }).catch(e => { $('menuNote').textContent = 'Could not load the beast model: ' + e.message; });

/* ------------------------------------------------------------ title */
$('title').innerHTML = 'UNIVERSAL<br>' + [...'BEASTS'].map((c, i) => `<span style="animation-delay:${i * .12}s;color:${COLORS[i % COLORS.length].color}">${c}</span>`).join('');

/* ------------------------------------------------------------ account */
async function refreshProfile() {
  if (!serverBase()) { S.profile = null; renderProfile(); return; }
  try { const c = await api.config(); S.discordEnabled = c.discord; } catch { S.discordEnabled = false; }
  if (getToken()) { try { S.profile = await api.me(); } catch { S.profile = null; } } else S.profile = null;
  renderProfile();
  if (S.profile && !S.profile.username) openUsername();
}
function renderProfile() {
  const p = S.profile;
  $('pname').textContent = p ? (p.username || p.discordName) : 'Guest';
  $('coins').textContent = p ? `🪙 ${p.coins} coins · ${p.wins} wins` : 'Log in to earn coins and save items';
  $('avatar').style.backgroundImage = p && p.avatar ? `url(${p.avatar})` : '';
  $('avatar').style.backgroundColor = colorOf(equipped().color);
  show('btnLogin', !p); show('btnLogout', !!p);
  $('btnLogin').disabled = !S.discordEnabled;
  const base = serverBase();
  $('btnQuick').disabled = $('btnRoom').disabled = !base;
  $('menuNote').textContent = !base ? 'Online play needs a game server. Set its address in config.js (see README). Practice vs Bots works offline.'
    : !S.discordEnabled ? 'Discord login is not set up on this server yet. You can still play online as a guest.'
    : p ? '' : 'Guests can play online too, but only logged-in beasts earn coins and keep items.';
}
$('btnLogin').onclick = async () => { try { await loginWithDiscord(); } catch (e) { $('menuNote').textContent = e.message; } };
$('btnLogout').onclick = async () => { try { await api.logout(); } catch {} setToken(null); S.profile = null; renderProfile(); };
onDeepLinkLogin(() => refreshProfile());
captureTokenFromUrl();
refreshProfile();

function openUsername() {
  show('userPanel'); $('unameErr').textContent = '';
  $('unameInput').value = (S.profile && (S.profile.username || (S.profile.discordName || '').replace(/[^A-Za-z0-9_]/g, '').slice(0, 16))) || '';
  $('unameInput').focus();
}
$('unameSave').onclick = async () => {
  try { S.profile = await api.setUsername($('unameInput').value.trim()); show('userPanel', false); renderProfile(); }
  catch (e) { $('unameErr').textContent = e.message; }
};
$('unameInput').addEventListener('keydown', e => { if (e.key === 'Enter') $('unameSave').click(); });
$('pname').onclick = () => { if (S.profile) openUsername(); };

/* ------------------------------------------------------------ locker / shop */
const HAT_ICON = {h_none: '🚫', h_party: '🥳', h_bunny: '🐰', h_horns: '😈', h_beanie: '🧶', h_tophat: '🎩', h_propeller: '🚁', h_crown: '👑'};
function renderLocker() {
  const eq = equipped(), own = owned(), coins = S.profile ? S.profile.coins : 0;
  $('lockerCoins').textContent = S.profile ? `🪙 ${coins}` : '';
  $('lockerNote').textContent = S.profile ? 'Win online rounds to earn coins (+10 per round, +50 per win).' : 'Log in with Discord to buy items and keep them on every device.';
  const card = (it, isHat) => {
    const has = own.includes(it.id), on = eq[isHat ? 'hat' : 'color'] === it.id;
    const vis = isHat ? `<div class="hatico">${HAT_ICON[it.id] || '🎁'}</div>` : `<div class="sw" style="background:${it.color}"></div>`;
    const btn = on ? '<button class="ghost" disabled>Equipped</button>'
      : has ? `<button data-eq="${it.id}">Equip</button>`
      : `<button class="alt" data-buy="${it.id}" ${!S.profile || coins < it.price ? 'disabled' : ''}>🪙 ${it.price}</button>`;
    return `<div class="item ${on ? 'eq' : ''}">${vis}<div>${it.name}</div>${btn}</div>`;
  };
  $('gridColors').innerHTML = COLORS.map(c => card(c, false)).join('');
  $('gridHats').innerHTML = HATS.map(h => card(h, true)).join('');
}
$('lockerPanel').addEventListener('click', async e => {
  const eqId = e.target.dataset.eq, buyId = e.target.dataset.buy; $('lockerErr').textContent = '';
  try {
    if (eqId) {
      const slot = eqId.startsWith('c_') ? 'color' : 'hat';
      if (S.profile) S.profile = await api.equip({[slot]: eqId});
      else { S.local.equipped[slot] = eqId; localStorage.setItem('ub_local', JSON.stringify(S.local)); }
    } else if (buyId) S.profile = await api.buy(buyId);
    renderLocker(); renderProfile(); previewLook();
  } catch (err) { $('lockerErr').textContent = err.message; }
});
$('btnLocker').onclick = () => { renderLocker(); show('lockerPanel'); previewLook(); };
$('lockerClose').onclick = () => show('lockerPanel', false);
function previewLook() {               // dress the first demo beast in your look
  if (S.mode !== 'menu' || !S.match) return;
  const p = S.match.players[0]; if (!p) return;
  p.color = equipped().color; p.hat = equipped().hat; p.name = S.profile ? (S.profile.username || 'You') : 'You';
}

/* ------------------------------------------------------------ game modes */
function startDemo() {                  // menu backdrop: bots brawling
  stopGame(); S.mode = 'menu';
  S.match = new Match({arena: Math.floor(Math.random() * ARENAS.length), minPlayers: 4, onEvent: () => {}});
  const p = S.match.addPlayer({id: 'demo', name: 'You', color: equipped().color, hat: equipped().hat, bot: true});
  S.match.startRound(); S.meId = null; void p;
  show('menu'); show('hud', false);
}
function startOffline() {
  stopGame(); S.mode = 'offline';
  S.match = new Match({arena: Math.floor(Math.random() * ARENAS.length), minPlayers: 4, onEvent: e => onGameEvent(e)});
  const name = S.profile ? (S.profile.username || 'You') : 'You';
  S.match.addPlayer({id: 'me', name, color: equipped().color, hat: equipped().hat});
  S.match.timer = .3; S.meId = 'me';
  enterHud('PRACTICE');
}
function startOnline(room) {
  stopGame(); S.mode = 'online'; S.meId = null;
  S.online = new Online({room, color: equipped().color,
    onWelcome: m => { S.meId = m.id; $('roomTag').textContent = m.private ? `Room ${m.room}` : 'Quick Match'; },
    onEvent: e => onGameEvent(e),
    onReward: m => { toast(`+${m.coins} coins${m.won ? ' — round win!' : ''}`); if (S.profile) { S.profile.coins = m.total; } },
    onClose: () => { if (S.mode === 'online') { banner('Disconnected', 'Returning to menu…'); setTimeout(() => { if (S.mode === 'online') startDemo(); }, 2000); } }});
  enterHud('Connecting…');
}
function enterHud(tag) {
  show('menu', false); show('hud'); $('roomTag').textContent = tag; banner('', '');
  show('touch', isTouch());
}
function stopGame() {
  if (S.online) { S.online.close(); S.online = null; }
  S.match = null; R.clearBeasts();
}
$('btnOffline').onclick = () => { audio(); if (ready) startOffline(); };
$('btnQuick').onclick = () => { audio(); if (ready) startOnline(null); };
$('btnRoom').onclick = () => {
  audio(); if (!ready) return;
  let code = $('roomCode').value.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!code) { code = Math.random().toString(36).slice(2, 7).toUpperCase(); $('roomCode').value = code; }
  startOnline(code);
};
$('leave').onclick = () => { startDemo(); refreshProfile(); };
addEventListener('keydown', e => { if (e.code === 'Escape' && S.mode !== 'menu') $('leave').click(); });

/* ------------------------------------------------------------ events, HUD */
let bannerT = 0;
function banner(a, b = '', t = 2.2) { $('banner').textContent = a; $('sub').textContent = b; bannerT = t; }
let toastT = 0;
function toast(s) { $('toast').textContent = s; $('toast').style.opacity = 1; toastT = 3; sfx(880, .12, 'triangle', .08); sfx(1320, .2, 'triangle', .08, 0, .1); }
const nameOf = id => { const snap = currentSnap(); const p = snap && snap.pl.find(q => q.id === id); return p ? p.n : '?'; };
function onGameEvent(e) {
  const mine = e.id === S.meId;
  switch (e.e) {
    case 'round': banner(ARENAS[e.arena].name, `Round ${e.round} · last beast standing wins`, 3); sfx(330, .2, 'triangle', .08); break;
    case 'go': banner('GO!', '', 1); sfx(660, .25, 'square', .08, 1.5); break;
    case 'swing': if (mine) sfx(240, .05, 'triangle', .03); break;
    case 'hit': sfx(e.head ? 110 : 150, .1, 'square', .1, .5); R.burst(e.p, '#fff6c2', 8, 3); if (mine || e.by === S.meId) buzz(15); break;
    case 'ko': sfx(700, .45, 'sawtooth', .06, .25); if (mine) { banner('KNOCKED OUT!', 'mash nothing — you will wake up', 1.6); buzz([40, 30, 40]); } break;
    case 'jump': if (mine) sfx(300, .12, 'sine', .05, 1.8); break;
    case 'grab': if (mine) sfx(520, .05, 'sine', .05); break;
    case 'throw': sfx(200, .3, 'sine', .07, 3); break;
    case 'out': {
      R.burst(e.p, '#d8f2ff', 24, 5, .09); sfx(90, .5, 'sawtooth', .08, .4);
      if (mine) { banner('YOU\'RE OUT!', 'spectating until the next round', 2); buzz(150); }
      else if (e.by && e.by === S.meId) { banner(`You eliminated ${nameOf(e.id)}!`, '', 1.5); }
      break;
    }
    case 'roundEnd': {
      const w = e.winner;
      banner(w ? (w === S.meId ? 'YOU WIN THE ROUND!' : `${nameOf(w)} WINS!`) : 'DRAW!', '', 4);
      if (w === S.meId) { sfx(523, .15, 'triangle', .1); sfx(659, .15, 'triangle', .1, 0, .15); sfx(784, .35, 'triangle', .1, 0, .3); }
      break;
    }
  }
}
function renderPlayers(snap) {
  const html = snap.pl.map(p => `<div class="pchip ${p.b ? '' : 'out'}"><i style="background:${colorOf(p.c)}"></i>${p.id === S.meId ? '<u>' : ''}${esc(p.n)}${p.id === S.meId ? '</u>' : ''}${p.bot ? ' 🤖' : ''} <b>${'★'.repeat(Math.min(5, p.wn))}</b></div>`).join('');
  if ($('players').innerHTML !== html) $('players').innerHTML = html;
}
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
function currentSnap() {
  if (S.online) { const s = S.online.sample(); return s && s.a; }
  return S.lastSnap || null;
}

/* ------------------------------------------------------------ main loop */
let last = performance.now(), acc = 0, hudT = 0;
function frame(now) {
  const dt = Math.min(.1, (now - last) / 1000); last = now;
  if (ready) {
    let sample = null;
    if (S.match) {                                    // offline or menu demo: run the sim locally
      if (S.mode === 'offline') S.match.setInput('me', readInput());
      acc += dt; let n = 0;
      while (acc >= DT && n++ < 6) { S.match.step(); acc -= DT; }
      S.lastSnap = S.match.snapshot(); sample = {a: S.lastSnap, b: null, alpha: 0};
    } else if (S.online) {
      S.online.sendInput(readInput());
      sample = S.online.sample();
    }
    R.render(dt, sample, S.meId);
    if (S.mode !== 'menu' && sample) {
      hudT -= dt; if (hudT <= 0) { renderPlayers(sample.a); hudT = .25; }
      const a = sample.a;
      if (a.st === 'countdown' && bannerT <= 0) banner(String(a.tm), ARENAS[a.ar].name, .2);
      if (a.st === 'waiting' && bannerT <= 0) banner('Waiting for players…', S.online && S.online.room ? `Room ${S.online.room}` : '', .2);
      if (S.online) $('roomTag').title = `ping ${S.online.ping} ms`;
    }
  }
  if (bannerT > 0) { bannerT -= dt; if (bannerT <= 0) banner('', '', 0); }
  if (toastT > 0) { toastT -= dt; if (toastT <= 0) $('toast').style.opacity = 0; }
  requestAnimationFrame(frame);
}
setupTouch();
requestAnimationFrame(frame);
window.UB = {S, R};
void isNative; void itemById;
