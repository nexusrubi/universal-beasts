// Universal Beasts — app shell: menus, Discord login, username, locker/shop, offline & online play.
import {Renderer} from './render.js';
import {readInput, setupTouch, isTouch, consumeLook, lookKeys, setupMouseLook, setupTouchLook} from './input.js';
import {api, serverBase, isNative, getToken, setToken, captureTokenFromUrl, onDeepLinkLogin, loginWithDiscord, Online} from './net.js';
import {Match, DT, ARENAS, PLAY_ARENAS, DEFAULT_MODS} from '../shared/sim.js';
import * as SFX from './sfx.js';
import {hasSupabase, accounts} from './accounts.js';
import {RtOnline} from './rt.js';
const onlineOK = () => hasSupabase || !!serverBase();
import {COLORS, HATS, SKINS, DEFAULT_OWNED, DEFAULT_EQUIPPED, SLOTS, colorOf, itemById} from '../shared/items.js';

const $ = id => document.getElementById(id);
const show = (id, v = true) => $(id).classList.toggle('hidden', !v);
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));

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
const equipped = () => {
  const eq = {...DEFAULT_EQUIPPED, ...(S.profile ? S.profile.equipped : S.local.equipped)};
  if (!S.profile) for (const k in eq) { const it = itemById(eq[k]); if (it && it.price > 0) eq[k] = DEFAULT_EQUIPPED[k]; }   // guests only get free items
  return eq;
};
const owned = () => S.profile ? S.profile.owned : DEFAULT_OWNED;

/* ------------------------------------------------------------ audio */
function audio() { SFX.initAudio(); SFX.setVolume(S.settings.vol); }
addEventListener('pointerdown', audio, {once: false}); addEventListener('keydown', audio);
const sfx = (f, dur, type = 'square', vol = .1, slide = 0, delay = 0) => SFX.blip(f, slide ? f * slide : f, type, vol * .8, delay);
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
  if (hasSupabase) { try { S.profile = await accounts.me(); } catch { S.profile = null; } renderProfile(); return; }
  if (!serverBase()) { S.profile = null; renderProfile(); return; }
  try { const c = await api.config(); S.discordEnabled = c.discord; } catch { S.discordEnabled = false; }
  if (getToken()) { try { S.profile = await api.me(); } catch { S.profile = null; } } else S.profile = null;
  renderProfile();
  if (S.profile && !S.profile.username) openUsername();
}
function renderProfile() {
  const p = S.profile;
  $('pname').innerHTML = (p && p.owner ? '<span class="ham" title="Owner">🔨</span> ' : '') + esc(p ? (p.username || p.discordName) : 'Guest');
  show('btnAdmin', isOwner()); if (!isOwner()) show('adminPanel', false);
  $('coins').textContent = p ? `🪙 ${p.coins} coins · ${p.wins} wins` : 'Log in to earn coins and save items';
  $('avatar').style.backgroundImage = p && p.avatar ? `url(${p.avatar})` : '';
  $('avatar').style.backgroundColor = colorOf(equipped().color);
  const eq = equipped();
  $('lookCard').innerHTML = `Your beast: <b>${(itemById(eq.skin) || {}).name || 'Plush'}</b> · <b>${(itemById(eq.color) || {}).name}</b> · <b>${(itemById(eq.hat) || {}).name}</b>`;
  show('btnLogin', !p); show('btnLogout', !!p);

  const base = onlineOK();
  $('btnQuick').disabled = $('btnRoom').disabled = $('btnRoomOpen').disabled = !base;
  $('menuNote').textContent = !base ? 'Online play and accounts need the game server (see README). Practice and Training work offline.' : '';
}
/* ------------------------------------------------------------ username + password accounts */
let accMode = 'login';
function setAccMode(m) {
  accMode = m; const reg = m === 'register';
  $('accTitle').textContent = reg ? 'Create account' : 'Log in';
  $('accGo').textContent = reg ? 'Create account' : 'Log in';
  show('accPass2', reg); $('accPass').autocomplete = reg ? 'new-password' : 'current-password';
  $('accSwapTxt').textContent = reg ? 'Have an account?' : 'New here?';
  $('accSwap').textContent = reg ? 'Log in' : 'Create an account';
  $('accErr').textContent = '';
}
$('btnLogin').onclick = () => {
  audio();
  if (!onlineOK()) return info('Accounts need the game server',
    'Accounts are saved on the Universal Beasts server, and this build has no server address yet. ' +
    'Deploy the server (see README → Run the server), set the UB_SERVER_URL variable in the GitHub repo, then rebuild the app.');
  setAccMode('login'); show('accPanel'); $('accUser').focus();
};
$('accClose').onclick = () => show('accPanel', false);
$('accSwap').onclick = e => { e.preventDefault(); setAccMode(accMode === 'login' ? 'register' : 'login'); };
$('accGo').onclick = async () => {
  const u = $('accUser').value.trim(), p = $('accPass').value;
  $('accErr').textContent = '';
  if (accMode === 'register' && p !== $('accPass2').value) { $('accErr').textContent = 'Passwords do not match'; return; }
  $('accGo').disabled = true;
  try {
    const A = hasSupabase ? accounts : api;
    const r = accMode === 'register' ? await A.register(u, p) : await A.login(u, p);
    if (r.token) setToken(r.token); S.profile = r.profile; $('accPass').value = $('accPass2').value = '';
    show('accPanel', false); renderProfile(); previewLook(); toast(accMode === 'register' ? `Welcome, ${u}!` : `Welcome back, ${r.profile.username}!`);
  } catch (err) { $('accErr').textContent = err.message === 'offline' ? 'Cannot reach the server' : err.message; }
  $('accGo').disabled = false;
};
for (const id of ['accUser', 'accPass', 'accPass2']) $(id).addEventListener('keydown', e => { if (e.key === 'Enter') $('accGo').click(); });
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
$('btnLogout').onclick = async () => { try { await (hasSupabase ? accounts : api).logout(); } catch {} setToken(null); S.profile = null; renderProfile(); };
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
      if (S.profile) S.profile = await (hasSupabase ? accounts : api).equip({[slot]: eqId});
      else { S.local.equipped[slot] = eqId; localStorage.setItem('ub_local', JSON.stringify(S.local)); }
    } else if (buyId) S.profile = await (hasSupabase ? accounts : api).buy(buyId);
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
$('setVol').oninput = e => { S.settings.vol = +e.target.value; SFX.setVolume(S.settings.vol); saveSettings(); renderSettings(); };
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
  S.match = new Match({arena: PLAY_ARENAS[Math.floor(Math.random() * PLAY_ARENAS.length)], minPlayers: 4, onEvent: () => {}});
  S.match.addPlayer({id: 'demo', name: 'You', color: equipped().color, hat: equipped().hat, skin: equipped().skin, bot: true});
  S.match.startRound(); S.meId = null; R.menuFollow = 'demo'; R.spectate = false;
  show('menu'); show('hud', false);
}
function startOffline() {
  stopGame(); S.mode = 'offline';
  S.match = new Match({arena: PLAY_ARENAS[Math.floor(Math.random() * PLAY_ARENAS.length)], minPlayers: 4, onEvent: e => onGameEvent(e)});
  const name = S.profile ? (S.profile.username || 'You') : 'You';
  S.match.addPlayer({id: 'me', name, color: equipped().color, hat: equipped().hat, skin: equipped().skin, owner: isOwner()});
  S.match.timer = .3; S.meId = 'me';
  enterHud('PRACTICE');
}
function startTraining() {
  stopGame(); S.mode = 'offline';
  S.match = new Match({training: true, mods: S.mods, onEvent: e => onGameEvent(e)});
  const name = S.profile ? (S.profile.username || 'You') : 'You';
  S.match.addPlayer({id: 'me', name, color: equipped().color, hat: equipped().hat, skin: equipped().skin, owner: isOwner()});
  S.match.startRound(); S.meId = 'me';
  enterHud('TRAINING'); show('hMods', true); renderMods();
}
/* ------------------------------------------------------------ owner panel */
function isOwner() { return !!(S.profile && S.profile.owner); }
function adminCmd(cmd, arg) {
  if (!isOwner()) return;
  if (S.mode === 'offline' && S.match) { if (!S.match.admin('me', cmd, arg)) admMsg('Not available right now'); return; }
  if (S.mode === 'online' && S.online && S.online.rt) { S.online.admin(cmd, arg).catch(err => admMsg(err.message)); return; }
  admMsg('Start a match first');
}
function admMsg(t) { $('admMsg').textContent = t; }
function resetAdminToggles() { for (const el of document.querySelectorAll('#adminPanel [data-adm]')) el.checked = false; }
function renderAdminPlayers() {
  const snap = currentSnap(), pl = snap ? snap.pl.filter(p => p.id !== S.meId && !p.bot) : [];
  show('admGame', S.mode !== 'menu');
  $('admPlayers').innerHTML = pl.length ? pl.map(p => `<div class="pr"><span>${p.o ? '🔨 ' : ''}${esc(p.n)}</span><button class="warn" data-kick="${esc(p.id)}">Kick</button></div>`).join('')
    : '<div style="opacity:.7">No other players here' + (S.mode === 'offline' ? ' (offline)' : '') + '</div>';
}
function openAdmin() {
  if (!isOwner()) return;
  if (document.exitPointerLock) document.exitPointerLock();
  show('modPanel', false); renderAdminPlayers(); admMsg('');
  $('adminPanel').classList.toggle('hidden');
}
$('btnAdmin').onclick = openAdmin; $('hAdmin').onclick = openAdmin; $('admClose').onclick = () => show('adminPanel', false);
setInterval(() => { if (!$('adminPanel').classList.contains('hidden')) renderAdminPlayers(); }, 1500);
$('adminPanel').addEventListener('change', e => { const k = e.target.dataset.adm; if (k) adminCmd(k, e.target.checked); });
$('adminPanel').addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.admc) adminCmd(b.dataset.admc);
  if (b.dataset.kick) adminCmd('kick', b.dataset.kick);
  const act = b.dataset.acc; if (!act) return;
  const user = $('admUser').value.trim(), amt = +$('admAmt').value || 0;
  if (!user) return admMsg('Type a username first');
  try {
    const p = act === 'coins' ? await accounts.adminCoins(user, amt) : act === 'unlock' ? await accounts.adminUnlockAll(user) : await accounts.adminBan(user, act === 'ban');
    admMsg(act === 'coins' ? `${p.username} now has ${p.coins} coins` : act === 'unlock' ? `${p.username} owns every item` : `${p.username} is ${p.banned ? 'banned' : 'not banned'}`);
    if (S.profile && p.id === S.profile.id) { S.profile = p; renderProfile(); }
  } catch (err) { admMsg(err.message); }
});
/* ------------------------------------------------------------ training mod menu */
S.mods = {...DEFAULT_MODS, ...JSON.parse(localStorage.getItem('ub_mods') || '{}')};
const MOD_SLIDERS = [
  ['power', 'Hit power', 1, 10, .5, 'x'], ['knock', 'Knockback', 1, 10, .5, 'x'], ['gravity', 'Gravity', .2, 2, .1, 'x'],
  ['jump', 'Jump height', 1, 4, .25, 'x'], ['speed', 'Run speed', 1, 3, .25, 'x'], ['time', 'Game speed', .25, 1.5, .05, 'x'],
  ['dummies', 'Dummies', 0, 7, 1, ''],
];
const MOD_TOGGLES = [['oneHit', 'One-hit KO'], ['god', 'God mode (you never get dizzy)'], ['fight', 'Dummies fight back'], ['grip', 'Iron grip (grabs never slip)']];
function renderMods() {
  const m = S.mods;
  $('modList').innerHTML = MOD_SLIDERS.map(([k, label, mn, mx, st, u]) =>
    `<div class="set mod"><span>${label}</span><input type="range" data-mod="${k}" min="${mn}" max="${mx}" step="${st}" value="${m[k]}"><span>${(+m[k]).toFixed(st < 1 ? 2 : 0).replace(/\.?0+$/, '') || '0'}${u}</span></div>`).join('')
    + MOD_TOGGLES.map(([k, label]) => `<label class="tog"><input type="checkbox" data-mod="${k}" ${m[k] ? 'checked' : ''}> ${label}</label>`).join('');
}
function applyMods(patch) {
  Object.assign(S.mods, patch); localStorage.setItem('ub_mods', JSON.stringify(S.mods));
  if (S.match && S.match.training) S.match.setMods(S.mods);
}
$('modList').addEventListener('input', e => {
  const k = e.target.dataset.mod; if (!k) return;
  applyMods({[k]: e.target.type === 'checkbox' ? e.target.checked : +e.target.value});
  if (e.target.type === 'range') e.target.nextElementSibling.textContent = (+e.target.value).toFixed(+e.target.step < 1 ? 2 : 0).replace(/\.?0+$/, '') + (MOD_SLIDERS.find(x => x[0] === k)[5]);
});
$('hMods').onclick = () => { if (document.exitPointerLock) document.exitPointerLock(); renderMods(); $('modPanel').classList.toggle('hidden'); };
$('modClose').onclick = () => show('modPanel', false);
$('modReset').onclick = () => { applyMods({...DEFAULT_MODS}); renderMods(); };
$('modRespawn').onclick = () => { if (S.match && S.match.training) S.match.resetDummies(); };
$('modPreset').onclick = () => { applyMods({power: 8, knock: 8}); renderMods(); toast('💥 Super punch!'); };
function startOnline(room) {
  if (!hasSupabase) return startServerOnline(room);
  stopGame(); S.mode = 'online'; S.meId = null;
  const eq = equipped(), name = S.profile ? S.profile.username : 'Guest' + Math.floor(1000 + Math.random() * 9000);
  S.online = new RtOnline({room, name, color: eq.color, hat: eq.hat, skin: eq.skin, owner: isOwner(),
    onWelcome: m => { S.meId = m.id; $('roomTag').textContent = m.private ? `Room ${m.room}` : 'Quick Match'; },
    onHost: isHost => { $('roomTag').title = isHost ? 'You are hosting this match' : ''; },
    onEvent: e => {
      onGameEvent(e);
      if (e.e === 'roundEnd' && S.profile && e.players && e.players.some(p => p.id === S.meId)) {   // coins for playing the round
        accounts.reward(e.winner === S.meId).then(p => { const gain = p.coins - S.profile.coins; S.profile = p; if (gain > 0) toast(`+${gain} coins${e.winner === S.meId ? ' — round win!' : ''}`); }).catch(() => {});
      }
    },
    onClose: () => { if (S.mode === 'online') { banner(S.online && S.online.kickedMe ? 'Removed from the room' : 'Disconnected', 'Returning to menu…'); setTimeout(() => { if (S.mode === 'online') startDemo(); }, 2000); } }});
  enterHud('Connecting…');
}
function startServerOnline(room) {
  stopGame(); S.mode = 'online'; S.meId = null;
  S.online = new Online({room, color: equipped().color, skin: equipped().skin,
    onWelcome: m => { S.meId = m.id; $('roomTag').textContent = m.private ? `Room ${m.room}` : 'Quick Match'; },
    onEvent: e => onGameEvent(e),
    onReward: m => { toast(`+${m.coins} coins${m.won ? ' — round win!' : ''}`); if (S.profile) { S.profile.coins = m.total; } },
    onClose: () => { if (S.mode === 'online') { banner('Disconnected', 'Returning to menu…'); setTimeout(() => { if (S.mode === 'online') startDemo(); }, 2000); } }});
  enterHud('Connecting…');
}
function enterHud(tag) {
  show('menu', false); show('hud'); $('roomTag').textContent = tag; banner('', ''); show('hMods', false); show('modPanel', false); R.menuFollow = null; R.camInit = false;
  $('feed').innerHTML = '';
  show('touch', isTouch());
  show('hAdmin', isOwner()); resetAdminToggles();
}
function stopGame() {
  if (S.online) { S.online.close(); S.online = null; }
  S.match = null; R.clearBeasts(); if (document.exitPointerLock && document.pointerLockElement) document.exitPointerLock();
}
$('btnTraining').onclick = () => { audio(); if (canFull && isTouch()) goFullscreen(); if (ready) startTraining(); };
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
// where a sound comes from: quieter with distance, panned left / right of the camera
function heard(e) {
  let p = e.p;
  if (!p) { const snap = currentSnap(), pl = snap && snap.pl.find(q => q.id === e.id); if (pl && pl.b) p = [pl.b[0], pl.b[1], pl.b[2]]; }
  if (!p || !R.camera) return [1, 0];
  const c = R.camera.position, dx = p[0] - c.x, dz = p[2] - c.z, d = Math.hypot(dx, p[1] - c.y, dz);
  const yaw = R.cam.yaw, rx = Math.cos(yaw), rz = -Math.sin(yaw);      // camera right
  return [Math.max(.08, Math.min(1, 5 / Math.max(5, d))), Math.max(-.8, Math.min(.8, (dx * rx + dz * rz) / Math.max(2, d)))];
}
function onGameEvent(e) {
  const mine = e.id === S.meId;
  const [vol, pan] = (e.e === 'round' || e.e === 'go' || e.e === 'roundEnd') ? [1, 0] : heard(e);
  switch (e.e) {
    case 'round': if (S.match && S.match.training) { banner('TRAINING', 'Open MODS (top right) to tweak the physics', 2.5); break; }
      banner(ARENAS[e.arena].name, `Round ${e.round} · last beast standing wins`, 3); sfx(330, .2, 'triangle', .08); break;
    case 'go': banner('GO!', '', 1); sfx(660, .25, 'square', .08, 1.5); break;
    case 'swing': SFX.swing(.8, mine ? 1 : vol * .7, pan); break;
    case 'hit': {
      const big = e.kind === 'haymaker' || e.kind === 'kick';
      if (e.kind === 'kick') SFX.kick(vol, pan); else SFX.hit(e.kind === 'haymaker' ? 1.4 + Math.min(1, (e.dmg || 0) / 60) : .7 + Math.min(.5, (e.dmg || 0) / 40), e.head, vol, pan); R.burst(e.p, big ? '#ffd24a' : '#fff6c2', big ? 16 : 8, big ? 5 : 3);
      R.burst(e.p, '#f4ecdc', big ? 8 : 4, 2, .03);                 // tufts of plush stuffing
      if (mine || e.by === S.meId) { buzz(big ? 40 : 15); if (big) R.shake = Math.max(R.shake, mine ? 1 : .5); }
      if (big && e.by === S.meId) feed(`💥 ${e.kind === 'kick' ? 'Dropkick' : 'Haymaker'} on ${esc(nameOf(e.id))}`);
      break;
    }
    case 'haymaker': SFX.swing(1.6, vol, pan); break;
    case 'kick': SFX.swing(1.3, vol, pan); break;
    case 'climb': if (mine) SFX.climb(); break;
    case 'step': if (vol > .3) SFX.step(e.pow || .5, mine ? 1 : vol * .8, pan); break;
    case 'land': SFX.thud(.6 + (e.pow || 0), vol, pan); if (mine) buzz(20); break;
    case 'slam': { const k = Math.min(2, (e.pow || 6) / 7); SFX.thud(k, vol, pan); if (e.p) R.burst(e.p, '#f4ecdc', 6, 2, .03); if (mine) { buzz(30); R.shake = Math.max(R.shake, .5 * k); } break; }
    case 'ko': SFX.ko(); feed(`💫 ${esc(nameOf(e.id))} is knocked out`); if (mine) { banner('KNOCKED OUT!', 'mash nothing — you will wake up', 1.6); buzz([40, 30, 40]); } break;
    case 'jump': SFX.jump(mine ? 1 : vol * .6); break;
    case 'grab': SFX.grab(mine ? 1 : vol * .6); break;
    case 'throw': SFX.throwIt(Math.min(2, (e.pow || 9) / 8), vol, pan); if (mine) buzz(25); break;
    case 'out': {
      { const lava = !!(ARENAS[R.arenaIndex] && ARENAS[R.arenaIndex].liquid && ARENAS[R.arenaIndex].liquid.kind === 'lava'), wet = !!(ARENAS[R.arenaIndex] && ARENAS[R.arenaIndex].liquid);
        R.burst(e.p, lava ? '#ffb347' : '#d8f2ff', 24, 5, .09); if (wet) SFX.splash(lava, Math.max(.4, vol)); else SFX.whoosh(1.2, vol, pan); }
      feed(e.by ? `🥊 ${esc(nameOf(e.by))} ➜ ${esc(nameOf(e.id))}` : `🌊 ${esc(nameOf(e.id))} fell out`);
      if (mine) { banner('YOU\'RE OUT!', S.match && S.match.training ? 'respawning…' : 'tap to watch other beasts', 2); buzz(150); }
      else if (e.by && e.by === S.meId) { banner(`You eliminated ${nameOf(e.id)}!`, '', 1.5); }
      break;
    }
    case 'kicked': feed(`🔨 ${esc(nameOf(e.id))} was kicked`); break;
    case 'admin': {
      const what = {launch: 'launched everyone 🚀', ko: 'knocked everyone out 💫', bring: 'pulled everyone in 🧲', arena: 'skipped the arena 🗺', slowmo: e.arg ? 'turned on slow motion' : 'turned off slow motion'}[e.cmd];
      if (what) feed(`<span class="ham">🔨 ${esc(nameOf(e.id))}</span> ${what}`);
      if (e.cmd === 'launch') SFX.throwIt(2); if (e.cmd === 'ko') SFX.ko();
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
function currentSnap() {
  if (S.online) { const s = S.online.sample(); return s && s.a; }
  return S.lastSnap || null;
}

/* ------------------------------------------------------------ camera + HUD */
function worldInput() {
  const i = readInput(), [x, z] = R.toWorld(i.mx, i.mz);
  // arms aim where the camera looks; sliding a finger on L / R / L+R swings them further
  const ap = Math.max(-1, Math.min(1, (.32 - R.cam.pitch) * 2.2 + (i.aimY || 0) * 1.2));   // look up = reach up
  const aw = R.aimYaw() - (i.aimX || 0) * 1.4;
  return {mx: x, mz: z, jump: i.jump, punch: i.punch, gl: i.gl, gr: i.gr, grab: i.grab, ap, aw};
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
  $('hTimer').textContent = S.match && S.match.training ? '∞ TRAINING' : a.st === 'playing' ? `⏱ ${Math.floor(a.tm / 60)}:${String(Math.floor(a.tm % 60)).padStart(2, '0')}` : a.st === 'countdown' ? 'GET READY' : '—';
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
      acc += dt * (S.match.training ? S.mods.time : 1); let n = 0;
      while (acc >= DT && n++ < 6) { S.match.step(); acc -= DT; }
      S.lastSnap = S.match.snapshot(); sample = {a: S.lastSnap, b: null, alpha: 0};
    } else if (S.online) {
      S.online.sendInput(worldInput()); if (S.online.update) S.online.update(dt);
      sample = S.online.sample();
    }
    applyLook(dt, sample);
    R.render(dt, sample, S.mode === 'menu' ? R.menuFollow : meAlive(sample) ? S.meId : null);
    if (S.mode !== 'menu' && sample) {
      hudT -= dt; if (hudT <= 0) { renderPlayers(sample.a); hudT = .25; }
      const a = sample.a;
      if (a.st === 'countdown' && bannerT <= 0) banner(String(a.tm), ARENAS[a.ar].name, .2);
      if (a.st === 'waiting' && bannerT <= 0) banner('Waiting for players…', S.online && S.online.room ? `Room ${S.online.room}` : '', .2);
      if (S.online && !S.online.rt) $('roomTag').title = `ping ${S.online.ping} ms`;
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
