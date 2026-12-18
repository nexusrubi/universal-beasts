// Universal Beasts — app shell: menus, Discord login, username, locker/shop, offline & online play.
import {Renderer} from './render.js';
import {readInput, setupTouch, isTouch, consumeLook, lookKeys, setupMouseLook, setupTouchLook} from './input.js';
import {api, serverBase, isNative, getToken, setToken, captureTokenFromUrl, onDeepLinkLogin, loginWithDiscord, Online} from './net.js';
import {Match, DT, ARENAS} from '../shared/sim.js';
import {COLORS, HATS, SKINS, DEFAULT_OWNED, DEFAULT_EQUIPPED, SLOTS, colorOf, itemById} from '../shared/items.js';

const $ = id => document.getElementById(id);
const show = (id, v = true) => $(id).classList.toggle('hidden', !v);

/* ------------------------------------------------------------ state */
const S = {
  mode: 'menu',            // menu | offline | online
  profile: null,           // server profile when logged in
  discordEnabled: false,
  local: JSON.parse(localStorage.getItem('ub_local') || 'null') || {equipped: {...DEFAULT_EQUIPPED}},
  settings: {sens: 1, invert: 0, quality: isTouch() ? 'med' : 'high', vol: .8, vib: 1, ...JSON.parse(localStorage.getItem('ub_settings') || '{}')},
  match: null, online: null, meId: null, events: [],
};
S.local.equipped = {...DEFAULT_EQUIPPED, ...S.local.equipped};
const equipped = () => ({...DEFAULT_EQUIPPED, ...(S.profile ? S.profile.equipped : S.local.equipped)});
const owned = () => S.profile ? S.profile.owned : DEFAULT_OWNED;

/* ------------------------------------------------------------ audio */
let AC = null;
function audio() { if (!AC) try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch {} if (AC && AC.state === 'suspended') AC.resume(); }
addEventListener('pointerdown', audio, {once: false}); addEventListener('keydown', audio);
function sfx(f, dur, type = 'square', vol = .1, slide = 0, delay = 0) {
  if (!AC) return; const t = AC.currentTime + delay, o = AC.createOscillator(), g = AC.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t); if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, f * slide), t + dur);
  g.gain.setValueAtTime(Math.max(.0011, vol * S.settings.vol), t); g.gain.exponentialRampToValueAtTime(.001, t + dur); o.connect(g).connect(AC.destination); o.start(t); o.stop(t + dur);
}
const buzz = ms => { if (S.settings.vib && navigator.vibrate) try { navigator.vibrate(ms); } catch {} };

/* ------------------------------------------------------------ renderer */
const R = new Renderer($('c'));
let ready = false;
R.setQuality(S.settings.quality);
R.load().then(() => { ready = true; startDemo(); }).catch(e => { $('menuNote').textContent = 'Could not load the beast model: ' + e.message; });

/* ------------------------------------------------------------ title */
$('title').innerHTML = '<span class="t1">UNIVERSAL</span><span class="t2">' + [...'BEASTS'].map((c, i) => `<span style="animation-delay:${i * .12}s">${c}</span>`).join('') + '</span>';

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
  const eq = equipped();
  $('lookCard').innerHTML = `Your beast: <b>${(itemById(eq.skin) || {}).name || 'Plush'}</b> · <b>${(itemById(eq.color) || {}).name}</b> · <b>${(itemById(eq.hat) || {}).name}</b>`;
  show('btnLogin', !p); show('btnLogout', !!p);

  const base = serverBase();
  $('btnQuick').disabled = $('btnRoom').disabled = $('btnRoomOpen').disabled = !base;
  $('menuNote').textContent = !base ? 'Online play and Discord login need the game server (see README). Practice works offline.'
    : !S.discordEnabled ? 'Discord login is not switched on for this server yet. You can still play online as a guest.' : '';
}
$('btnLogin').onclick = async () => {
  audio();
  if (!serverBase()) return info('Discord login needs a server',
    'Logging in happens on the Universal Beasts server, and this build has no server address yet. ' +
    'Deploy the server (see README → Run the server), set the UB_SERVER_URL variable in the GitHub repo, then rebuild the app.');
  if (!S.discordEnabled) { await refreshProfile(); if (!S.discordEnabled) return info('Discord login is off on this server',
    'The server is running but has no Discord app keys. Set DISCORD_CLIENT_ID, DISCORD_CLIENT_SECRET and PUBLIC_URL on the server ' +
    '(README → Set up Discord login), and add the redirect URL shown in the server log to your Discord app.'); }
  try { await loginWithDiscord(); } catch (e) { info('Could not open Discord', e.message); }
};
function info(title, text) {
  let el = $('infoPanel');
  if (!el) { el = document.createElement('div'); el.id = 'infoPanel'; el.className = 'panel'; document.body.appendChild(el); el.onclick = e => { if (e.target === el || e.target.tagName === 'BUTTON') el.remove(); }; }
  el.innerHTML = `<div class="card" style="max-width:440px"><h2>${esc(title)}</h2><p style="opacity:.85;line-height:1.45">${esc(text)}</p><button>OK</button></div>`;
}
$('btnRoomOpen').onclick = () => { $('roomRow').classList.toggle('hidden'); if (!$('roomRow').classList.contains('hidden')) $('roomCode').focus(); };
/* ------------------------------------------------------------ fullscreen */
function goFullscreen() {
  const d = document.documentElement, rq = d.requestFullscreen || d.webkitRequestFullscreen;
  if (rq && !document.fullscreenElement && !document.webkitFullscreenElement) try { const r = rq.call(d, {navigationUI: 'hide'}); if (r && r.catch) r.catch(() => {}); } catch {}
  try { screen.orientation && screen.orientation.lock && screen.orientation.lock('landscape').catch(() => {}); } catch {}
}
const canFull = !isNative && !!(document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen);
show('btnFull', canFull);
$('btnFull').onclick = () => { if (document.fullscreenElement) document.exitFullscreen(); else goFullscreen(); };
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
const SKIN_ICON = {s_plush: '🧸', s_smooth: '🫧', s_patch: '🪡', s_knit: '🧶'};
const SKIN_DESC = {s_plush: 'fuzzy worn fabric', s_smooth: 'shiny vinyl', s_patch: 'sewn patches', s_knit: 'chunky knit'};
function renderLocker() {
  const eq = equipped(), own = owned(), coins = S.profile ? S.profile.coins : 0;
  $('lockerCoins').textContent = S.profile ? `🪙 ${coins}` : '';
  $('lockerNote').textContent = S.profile ? 'Win online rounds to earn coins (+10 per round, +50 per win).' : 'Log in with Discord to buy items and keep them on every device. Free items work as a guest.';
  const card = (it, slot) => {
    const has = own.includes(it.id) || (!S.profile && it.price === 0), on = eq[slot] === it.id;
    const vis = slot === 'hat' ? `<div class="hatico">${HAT_ICON[it.id] || '🎁'}</div>`
      : slot === 'skin' ? `<div class="hatico">${SKIN_ICON[it.id] || '🎁'}</div><div style="font-size:11px;opacity:.7">${SKIN_DESC[it.id] || ''}</div>`
      : `<div class="sw" style="background:${it.color}"></div>`;
    const btn = on ? '<button class="ghost" disabled>Equipped</button>'
      : has ? `<button data-eq="${it.id}">Equip</button>`
      : `<button class="alt" data-buy="${it.id}" ${!S.profile || coins < it.price ? 'disabled' : ''}>🪙 ${it.price}</button>`;
    return `<div class="item ${on ? 'eq' : ''}">${vis}<div>${it.name}</div>${btn}</div>`;
  };
  $('gridSkins').innerHTML = SKINS.map(c => card(c, 'skin')).join('');
  $('gridColors').innerHTML = COLORS.map(c => card(c, 'color')).join('');
  $('gridHats').innerHTML = HATS.map(h => card(h, 'hat')).join('');
}
$('lockerPanel').addEventListener('click', async e => {
  const tab = e.target.dataset.tab;
  if (tab) {
    for (const b of document.querySelectorAll('.tabs button')) b.classList.toggle('on', b.dataset.tab === tab);
    for (const p of document.querySelectorAll('[data-pane]')) p.classList.toggle('hidden', p.dataset.pane !== tab);
    return;
  }
  const eqId = e.target.dataset.eq, buyId = e.target.dataset.buy; $('lockerErr').textContent = '';
  try {
    if (eqId) {
      const slot = Object.keys(SLOTS).find(k => eqId.startsWith(SLOTS[k]));
      if (S.profile) S.profile = await api.equip({[slot]: eqId});
      else { S.local.equipped[slot] = eqId; localStorage.setItem('ub_local', JSON.stringify(S.local)); }
    } else if (buyId) S.profile = await api.buy(buyId);
    renderLocker(); renderProfile(); previewLook();
  } catch (err) { $('lockerErr').textContent = err.message; }
});
$('btnLocker').onclick = () => { renderLocker(); show('lockerPanel'); previewLook(); };
$('lockerClose').onclick = () => show('lockerPanel', false);

/* ------------------------------------------------------------ settings */
function saveSettings() { localStorage.setItem('ub_settings', JSON.stringify(S.settings)); }
function renderSettings() {
  const st = S.settings;
  $('setSens').value = st.sens; $('setSensV').textContent = (+st.sens).toFixed(2);
  $('setVol').value = st.vol; $('setVolV').textContent = Math.round(st.vol * 100) + '%';
  for (const [id, key] of [['setInvert', 'invert'], ['setQuality', 'quality'], ['setVib', 'vib']])
    for (const b of $(id).children) b.classList.toggle('on', String(st[key]) === b.dataset.v);
}
$('setSens').oninput = e => { S.settings.sens = +e.target.value; saveSettings(); renderSettings(); };
$('setVol').oninput = e => { S.settings.vol = +e.target.value; saveSettings(); renderSettings(); };
for (const [id, key] of [['setInvert', 'invert'], ['setQuality', 'quality'], ['setVib', 'vib']])
  $(id).onclick = e => { const v = e.target.dataset.v; if (v == null) return; S.settings[key] = key === 'quality' ? v : +v; saveSettings(); renderSettings(); if (key === 'quality') R.setQuality(v); };
$('btnSettings').onclick = $('hSettings').onclick = () => { if (document.exitPointerLock) document.exitPointerLock(); renderSettings(); show('settingsPanel'); };
$('settingsClose').onclick = () => show('settingsPanel', false);
function previewLook() {               // dress the first demo beast in your look
  if (S.mode !== 'menu' || !S.match) return;
  const p = S.match.players[0]; if (!p) return;
  p.color = equipped().color; p.hat = equipped().hat; p.skin = equipped().skin; p.name = S.profile ? (S.profile.username || 'You') : 'You';
}

/* ------------------------------------------------------------ game modes */
function startDemo() {                  // menu backdrop: bots brawling
  stopGame(); S.mode = 'menu';
  S.match = new Match({arena: Math.floor(Math.random() * ARENAS.length), minPlayers: 4, onEvent: () => {}});
  S.match.addPlayer({id: 'demo', name: 'You', color: equipped().color, hat: equipped().hat, skin: equipped().skin, bot: true});
  S.match.startRound(); S.meId = null; R.menuFollow = 'demo'; R.spectate = false;
  show('menu'); show('hud', false);
}
function startOffline() {
  stopGame(); S.mode = 'offline';
  S.match = new Match({arena: Math.floor(Math.random() * ARENAS.length), minPlayers: 4, onEvent: e => onGameEvent(e)});
  const name = S.profile ? (S.profile.username || 'You') : 'You';
  S.match.addPlayer({id: 'me', name, color: equipped().color, hat: equipped().hat, skin: equipped().skin});
  S.match.timer = .3; S.meId = 'me';
  enterHud('PRACTICE');
}
function startOnline(room) {
  stopGame(); S.mode = 'online'; S.meId = null;
  S.online = new Online({room, color: equipped().color, skin: equipped().skin,
    onWelcome: m => { S.meId = m.id; $('roomTag').textContent = m.private ? `Room ${m.room}` : 'Quick Match'; },
    onEvent: e => onGameEvent(e),
    onReward: m => { toast(`+${m.coins} coins${m.won ? ' — round win!' : ''}`); if (S.profile) { S.profile.coins = m.total; } },
    onClose: () => { if (S.mode === 'online') { banner('Disconnected', 'Returning to menu…'); setTimeout(() => { if (S.mode === 'online') startDemo(); }, 2000); } }});
  enterHud('Connecting…');
}
function enterHud(tag) {
  show('menu', false); show('hud'); $('roomTag').textContent = tag; banner('', ''); R.menuFollow = null; R.camInit = false;
  $('feed').innerHTML = '';
  show('touch', isTouch());
}
function stopGame() {
  if (S.online) { S.online.close(); S.online = null; }
  S.match = null; R.clearBeasts(); if (document.exitPointerLock && document.pointerLockElement) document.exitPointerLock();
}
$('btnOffline').onclick = () => { audio(); if (canFull && isTouch()) goFullscreen(); if (ready) startOffline(); };
$('btnQuick').onclick = () => { audio(); if (canFull && isTouch()) goFullscreen(); if (ready) startOnline(null); };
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
function feed(html) {
  const d = document.createElement('div'); d.innerHTML = html; $('feed').prepend(d);
  while ($('feed').children.length > 5) $('feed').lastChild.remove();
  setTimeout(() => d.remove(), 6000);
}
let toastT = 0;
function toast(s) { $('toast').textContent = s; $('toast').style.opacity = 1; toastT = 3; sfx(880, .12, 'triangle', .08); sfx(1320, .2, 'triangle', .08, 0, .1); }
const nameOf = id => { const snap = currentSnap(); const p = snap && snap.pl.find(q => q.id === id); return p ? p.n : '?'; };
function onGameEvent(e) {
  const mine = e.id === S.meId;
  switch (e.e) {
    case 'round': banner(ARENAS[e.arena].name, `Round ${e.round} · last beast standing wins`, 3); sfx(330, .2, 'triangle', .08); break;
    case 'go': banner('GO!', '', 1); sfx(660, .25, 'square', .08, 1.5); break;
    case 'swing': if (mine) sfx(240, .05, 'triangle', .03); break;
    case 'hit': {
      const big = e.kind === 'haymaker' || e.kind === 'kick';
      sfx(e.head ? 110 : 150, big ? .18 : .1, 'square', big ? .14 : .1, .5); R.burst(e.p, big ? '#ffd24a' : '#fff6c2', big ? 16 : 8, big ? 5 : 3);
      R.burst(e.p, '#f4ecdc', big ? 8 : 4, 2, .03);                 // tufts of plush stuffing
      if (mine || e.by === S.meId) { buzz(big ? 40 : 15); if (big) R.shake = Math.max(R.shake, mine ? 1 : .5); }
      if (big && e.by === S.meId) feed(`💥 ${e.kind === 'kick' ? 'Dropkick' : 'Haymaker'} on ${esc(nameOf(e.id))}`);
      break;
    }
    case 'haymaker': if (mine) sfx(160, .25, 'sawtooth', .07, 2.2); break;
    case 'kick': sfx(380, .18, 'triangle', .07, .5); break;
    case 'climb': if (mine) sfx(420, .2, 'sine', .06, 1.6); break;
    case 'ko': sfx(700, .45, 'sawtooth', .06, .25); feed(`💫 ${esc(nameOf(e.id))} is knocked out`); if (mine) { banner('KNOCKED OUT!', 'mash nothing — you will wake up', 1.6); buzz([40, 30, 40]); } break;
    case 'jump': if (mine) sfx(300, .12, 'sine', .05, 1.8); break;
    case 'grab': if (mine) sfx(520, .05, 'sine', .05); break;
    case 'throw': sfx(200, .3, 'sine', .07, 3); break;
    case 'out': {
      R.burst(e.p, '#d8f2ff', 24, 5, .09); sfx(90, .5, 'sawtooth', .08, .4);
      feed(e.by ? `🥊 ${esc(nameOf(e.by))} ➜ ${esc(nameOf(e.id))}` : `🌊 ${esc(nameOf(e.id))} fell out`);
      if (mine) { banner('YOU\'RE OUT!', 'tap to watch other beasts', 2); buzz(150); }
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

/* ------------------------------------------------------------ camera + HUD */
function worldInput() {
  const i = readInput(), [x, z] = R.toWorld(i.mx, i.mz);
  const ap = Math.max(-1, Math.min(1, (.32 - R.cam.pitch) * 2.2));   // look up = reach up
  return {...i, mx: x, mz: z, ap};
}
const meAlive = sample => !!(sample && S.meId && sample.a.pl.some(p => p.id === S.meId && p.b));
function applyLook(dt, sample) {
  const l = consumeLook(), playing = S.mode !== 'menu';
  if (!playing) return;
  const k = .0042 * S.settings.sens, inv = S.settings.invert ? -1 : 1;
  R.orbit(l.dx * k + lookKeys() * dt * 2.2 * S.settings.sens, l.dy * k * inv);
  R.spectate = !meAlive(sample);
  if (R.spectate && l.taps) R.specIdx = (R.specIdx || 0) + l.taps;
}
function updateHud(a) {
  const alive = a.pl.filter(p => p.b).length;
  $('hTimer').textContent = a.st === 'playing' ? `⏱ ${Math.floor(a.tm / 60)}:${String(Math.floor(a.tm % 60)).padStart(2, '0')}` : a.st === 'countdown' ? 'GET READY' : '—';
  $('hAlive').textContent = `🐾 ${alive} left`;
  const me = a.pl.find(p => p.id === S.meId);
  const st = me && me.b ? (me.ko ? 100 : me.st || 0) : 0;
  $('dizzyFill').style.width = st + '%';
  $('statusTxt').textContent = me && me.b ? (me.ko ? '💫 KNOCKED OUT' : st > 60 ? '😵 DIZZY — get away!' : me.ch ? '👊 CHARGING…' : me.g ? '✋ holding on' : '') : '';
  show('status', !!(me && me.b));
  $('bPunch').classList.toggle('charging', !!(me && me.ch));
  const spec = R.spectate && R.followId && R.followId !== S.meId;
  show('spec', !!spec); if (spec) $('spec').textContent = `👀 watching ${nameOf(R.followId)} · tap to switch`;
  show('cross', !isTouch() && !!document.pointerLockElement);
}

/* ------------------------------------------------------------ main loop */
let last = performance.now(), acc = 0, hudT = 0;
function frame(now) {
  const dt = Math.min(.1, (now - last) / 1000); last = now;
  if (ready) {
    let sample = null;
    if (S.match) {                                    // offline or menu demo: run the sim locally
      if (S.mode === 'offline') S.match.setInput('me', worldInput());
      acc += dt; let n = 0;
      while (acc >= DT && n++ < 6) { S.match.step(); acc -= DT; }
      S.lastSnap = S.match.snapshot(); sample = {a: S.lastSnap, b: null, alpha: 0};
    } else if (S.online) {
      S.online.sendInput(worldInput());
      sample = S.online.sample();
    }
    applyLook(dt, sample);
    R.render(dt, sample, S.mode === 'menu' ? R.menuFollow : meAlive(sample) ? S.meId : null);
    if (S.mode !== 'menu' && sample) {
      hudT -= dt; if (hudT <= 0) { renderPlayers(sample.a); hudT = .25; }
      const a = sample.a;
      if (a.st === 'countdown' && bannerT <= 0) banner(String(a.tm), ARENAS[a.ar].name, .2);
      if (a.st === 'waiting' && bannerT <= 0) banner('Waiting for players…', S.online && S.online.room ? `Room ${S.online.room}` : '', .2);
      if (S.online) $('roomTag').title = `ping ${S.online.ping} ms`;
      updateHud(a);
    }
  }
  if (bannerT > 0) { bannerT -= dt; if (bannerT <= 0) banner('', '', 0); }
  if (toastT > 0) { toastT -= dt; if (toastT <= 0) $('toast').style.opacity = 0; }
  requestAnimationFrame(frame);
}
setupTouch();
setupTouchLook($('look'));
setupMouseLook($('c'), () => S.mode !== 'menu');
$('look').addEventListener('mousedown', () => { if (S.mode !== 'menu' && !isTouch()) try { $('c').requestPointerLock(); } catch {} });
requestAnimationFrame(frame);
window.UB = {S, R};
void isNative; void itemById;
