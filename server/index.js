// Universal Beasts game server
//  - serves the web build (www/)
//  - Discord OAuth2 login, accounts, usernames, coins, item shop/locker
//  - online rooms: the server runs the physics (authoritative), clients send inputs
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {WebSocketServer} from 'ws';
import {Match, DT, SNAP_EVERY} from '../www/shared/sim.js';
import {itemById, REWARD, SLOTS, DEFAULT_EQUIPPED} from '../www/shared/items.js';
import * as db from './db.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'www');
const PORT = +process.env.PORT || 8080;
const PUBLIC_URL = (process.env.PUBLIC_URL || `http://localhost:${PORT}`).replace(/\/$/, '');
const DISCORD_CLIENT_ID = process.env.DISCORD_CLIENT_ID || '';
const DISCORD_CLIENT_SECRET = process.env.DISCORD_CLIENT_SECRET || '';
const APP_SCHEME = process.env.APP_SCHEME || 'universalbeasts';
const REDIRECT_URI = `${PUBLIC_URL}/auth/discord/callback`;
const ROOM_SIZE = 8;

/* ------------------------------------------------------------------ http helpers */
const MIME = {'.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css',
  '.glb': 'model/gltf-binary', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon'};
function send(res, code, body, headers = {}) {
  res.writeHead(code, {'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', ...headers});
  res.end(body);
}
const json = (res, code, obj) => send(res, code, JSON.stringify(obj), {'Content-Type': 'application/json'});
function readBody(req) {
  return new Promise((ok, fail) => {
    let s = ''; req.on('data', c => { s += c; if (s.length > 1e5) req.destroy(); });
    req.on('end', () => { try { ok(s ? JSON.parse(s) : {}); } catch (e) { fail(e); } }); req.on('error', fail);
  });
}
const bearer = req => (req.headers.authorization || '').replace(/^Bearer\s+/i, '') || null;
function serveStatic(req, res, pathname) {
  let p = path.normalize(decodeURIComponent(pathname)).replace(/^(\.\.[/\\])+/, '');
  if (p === '/' || p === '\\') p = '/index.html';
  const file = path.join(ROOT, p);
  if (!file.startsWith(ROOT)) return send(res, 403, 'forbidden');
  fs.readFile(file, (err, buf) => {
    if (err) return send(res, 404, 'not found');
    send(res, 200, buf, {'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache'});
  });
}

/* ------------------------------------------------------------------ Discord OAuth */
const pendingStates = new Map();   // state -> {platform, expires}
function startDiscordLogin(res, platform) {
  if (!DISCORD_CLIENT_ID || !DISCORD_CLIENT_SECRET) return send(res, 503, 'Discord login is not configured on this server (set DISCORD_CLIENT_ID and DISCORD_CLIENT_SECRET).');
  const state = crypto.randomBytes(16).toString('hex');
  pendingStates.set(state, {platform: platform === 'app' ? 'app' : 'web', expires: Date.now() + 10 * 60e3});
  const u = new URL('https://discord.com/oauth2/authorize');
  u.search = new URLSearchParams({client_id: DISCORD_CLIENT_ID, response_type: 'code', redirect_uri: REDIRECT_URI,
    scope: 'identify', state, prompt: 'none'}).toString();
  send(res, 302, '', {Location: u.toString()});
}
async function finishDiscordLogin(res, q) {
  const st = pendingStates.get(q.get('state'));
  pendingStates.delete(q.get('state'));
  if (!st || st.expires < Date.now()) return send(res, 400, 'Login expired, please try again.');
  if (!q.get('code')) return send(res, 400, 'Login was cancelled.');
  try {
    const tok = await fetch('https://discord.com/api/oauth2/token', {
      method: 'POST', headers: {'Content-Type': 'application/x-www-form-urlencoded'},
      body: new URLSearchParams({client_id: DISCORD_CLIENT_ID, client_secret: DISCORD_CLIENT_SECRET,
        grant_type: 'authorization_code', code: q.get('code'), redirect_uri: REDIRECT_URI})});
    if (!tok.ok) throw new Error('token exchange failed: ' + tok.status);
    const {access_token} = await tok.json();
    const me = await fetch('https://discord.com/api/users/@me', {headers: {Authorization: `Bearer ${access_token}`}});
    if (!me.ok) throw new Error('profile fetch failed: ' + me.status);
    const account = db.upsertDiscordAccount(await me.json());
    const session = db.createSession(account.id);
    const target = st.platform === 'app' ? `${APP_SCHEME}://auth?token=${session}` : `${PUBLIC_URL}/?token=${session}`;
    // a small page as well as the redirect, because some in-app browsers ignore 302s to custom schemes
    send(res, 302, `<!doctype html><meta http-equiv="refresh" content="0;url=${target}"><a href="${target}">Return to Universal Beasts</a>`,
      {Location: target, 'Content-Type': 'text/html'});
  } catch (e) {
    console.error('discord login error', e);
    send(res, 502, 'Discord login failed, please try again.');
  }
}

/* ------------------------------------------------------------------ API */
const USERNAME_RE = /^[A-Za-z0-9_]{3,16}$/;
const attempts = new Map();   // ip -> {n, reset}: at most 10 login/register tries a minute
function allowAttempt(ip) {
  const now = Date.now(), a = attempts.get(ip);
  if (!a || a.reset < now) { attempts.set(ip, {n: 1, reset: now + 60e3}); return true; }
  return ++a.n <= 10;
}
async function api(req, res, pathname) {
  const account = db.accountForToken(bearer(req));
  if (pathname === '/api/config') return json(res, 200, {accounts: true, discord: !!(DISCORD_CLIENT_ID && DISCORD_CLIENT_SECRET)});
  if (pathname === '/api/register' || pathname === '/api/login') {
    if (req.method !== 'POST') return json(res, 405, {error: 'POST only'});
    const ip = req.socket.remoteAddress || '?';
    if (!allowAttempt(ip)) return json(res, 429, {error: 'Too many tries. Wait a minute and try again.'});
    let body; try { body = await readBody(req); } catch { return json(res, 400, {error: 'bad json'}); }
    const name = String(body.username || '').trim(), pass = String(body.password || '');
    if (pathname === '/api/register') {
      if (!USERNAME_RE.test(name)) return json(res, 400, {error: 'Username: 3-16 letters, numbers or _'});
      if (pass.length < 6 || pass.length > 128) return json(res, 400, {error: 'Password must be at least 6 characters'});
      if (db.usernameTaken(name, null)) return json(res, 409, {error: 'That username is taken'});
      const acc = db.createPasswordAccount(name, pass);
      return json(res, 200, {token: db.createSession(acc.id), profile: db.publicProfile(acc)});
    }
    const acc = db.findByUsername(name);
    if (!db.checkPassword(acc, pass)) return json(res, 401, {error: 'Wrong username or password'});
    return json(res, 200, {token: db.createSession(acc.id), profile: db.publicProfile(acc)});
  }
  if (!account) return json(res, 401, {error: 'not logged in'});
  if (pathname === '/api/me') return json(res, 200, db.publicProfile(account));
  if (req.method !== 'POST') return json(res, 405, {error: 'POST only'});
  let body; try { body = await readBody(req); } catch { return json(res, 400, {error: 'bad json'}); }
  if (pathname === '/api/logout') { db.deleteSession(bearer(req)); return json(res, 200, {ok: true}); }
  if (pathname === '/api/password') {
    if (account.pw && !db.checkPassword(account, body.old)) return json(res, 401, {error: 'Current password is wrong'});
    if (String(body.password || '').length < 6) return json(res, 400, {error: 'Password must be at least 6 characters'});
    db.setPassword(account, body.password); return json(res, 200, {ok: true});
  }
  if (pathname === '/api/username') {
    const name = String(body.username || '').trim();
    if (!USERNAME_RE.test(name)) return json(res, 400, {error: 'Use 3-16 letters, numbers or _'});
    if (db.usernameTaken(name, account.id)) return json(res, 409, {error: 'That username is taken'});
    db.update(account, a => { a.username = name; });
    return json(res, 200, db.publicProfile(account));
  }
  if (pathname === '/api/buy') {
    const item = itemById(body.item);
    if (!item) return json(res, 404, {error: 'No such item'});
    if (account.owned.includes(item.id)) return json(res, 200, db.publicProfile(account));
    if (account.coins < item.price) return json(res, 402, {error: 'Not enough coins'});
    db.update(account, a => { a.coins -= item.price; a.owned.push(item.id); });
    return json(res, 200, db.publicProfile(account));
  }
  if (pathname === '/api/equip') {
    const eq = {...account.equipped};
    for (const slot of Object.keys(SLOTS)) if (body[slot]) {
      const it = itemById(body[slot]);
      if (!it || !account.owned.includes(it.id) || !it.id.startsWith(SLOTS[slot])) return json(res, 400, {error: 'You do not own that'});
      eq[slot] = it.id;
    }
    db.update(account, a => { a.equipped = eq; });
    return json(res, 200, db.publicProfile(account));
  }
  json(res, 404, {error: 'unknown endpoint'});
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, PUBLIC_URL);
  if (req.method === 'OPTIONS') return send(res, 204, '');
  if (url.pathname === '/auth/discord') return startDiscordLogin(res, url.searchParams.get('platform'));
  if (url.pathname === '/auth/discord/callback') return finishDiscordLogin(res, url.searchParams);
  if (url.pathname === '/healthz') return json(res, 200, {ok: true, rooms: rooms.size, players: [...rooms.values()].reduce((s, r) => s + r.clients.size, 0)});
  if (url.pathname.startsWith('/api/')) return api(req, res, url.pathname);
  serveStatic(req, res, url.pathname);
});

/* ------------------------------------------------------------------ rooms */
const rooms = new Map();   // code -> Room
const newCode = () => { let c; do { c = Math.random().toString(36).slice(2, 7).toUpperCase(); } while (rooms.has(c)); return c; };
class Room {
  constructor(code, isPrivate) {
    this.code = code; this.private = isPrivate; this.clients = new Map(); // ws -> client
    this.match = new Match({arena: Math.floor(Math.random() * 3), minPlayers: 4, maxPlayers: ROOM_SIZE, onEvent: e => this.onEvent(e)});
    this.acc = 0; this.last = Date.now(); this.empty = 0;
  }
  humans() { return this.clients.size; }
  add(ws, client) {
    this.clients.set(ws, client);
    this.match.addPlayer({id: client.id, name: client.name, color: client.color, hat: client.hat, skin: client.skin});   // spawns at the next round
    ws.send(JSON.stringify({t: 'welcome', id: client.id, room: this.code, private: this.private}));
  }
  remove(ws) {
    const c = this.clients.get(ws); if (!c) return;
    this.clients.delete(ws); this.match.removePlayer(c.id);
  }
  onEvent(e) {
    if (e.e === 'step') return;                       // footsteps are not sent over the network
    if (e.e === 'roundEnd') {
      for (const [ws, c] of this.clients) {
        if (!c.account) continue;
        const pl = e.players.find(p => p.id === c.id); if (!pl) continue;
        const coins = REWARD.round + (pl.won ? REWARD.win : 0);
        db.update(c.account, a => { a.coins += coins; a.rounds++; if (pl.won) a.wins++; });
        ws.send(JSON.stringify({t: 'reward', coins, total: c.account.coins, won: pl.won}));
      }
    }
    const msg = JSON.stringify({t: 'ev', ...e});
    for (const ws of this.clients.keys()) if (ws.readyState === 1) ws.send(msg);
  }
  update() {
    const now = Date.now(); this.acc += Math.min(250, now - this.last); this.last = now;
    while (this.acc >= DT * 1000) {
      this.match.step(); this.acc -= DT * 1000;
      if (this.match.tick % SNAP_EVERY === 0) {
        const msg = JSON.stringify({t: 'snap', s: this.match.snapshot()});
        for (const ws of this.clients.keys()) if (ws.readyState === 1 && ws.bufferedAmount < 256e3) ws.send(msg);
      }
    }
  }
}
function findRoom(code) {
  if (code) {
    code = code.toUpperCase();
    if (!rooms.has(code)) rooms.set(code, new Room(code, true));
    return rooms.get(code);
  }
  for (const r of rooms.values()) if (!r.private && r.humans() < ROOM_SIZE) return r;
  const r = new Room(newCode(), false); rooms.set(r.code, r); return r;
}
setInterval(() => {
  for (const [code, r] of rooms) {
    if (r.humans() === 0) { if (++r.empty > 60 * 30) rooms.delete(code); continue; }   // ~30 s grace
    r.empty = 0;
    try { r.update(); } catch (e) { console.error('room', code, 'crashed, restarting it:', e); for (const ws of r.clients.keys()) ws.close(); rooms.delete(code); }
  }
}, 1000 / 60);

/* ------------------------------------------------------------------ websockets */
const wss = new WebSocketServer({server, path: '/ws', maxPayload: 4096});
wss.on('connection', (ws, req) => {
  const q = new URL(req.url, PUBLIC_URL).searchParams;
  const account = db.accountForToken(q.get('token'));
  const id = (account ? account.id : 'g') + '-' + crypto.randomBytes(3).toString('hex');
  const name = account ? (account.username || account.discordName || 'Beast') : 'Guest' + Math.floor(1000 + Math.random() * 9000);
  const free = ['c_cream', 'c_bubblegum', 'c_sky'];
  const eq = account ? {...DEFAULT_EQUIPPED, ...account.equipped}
    : {color: free.includes(q.get('color')) ? q.get('color') : 'c_cream', hat: 'h_none', skin: q.get('skin') === 's_smooth' ? 's_smooth' : 's_plush'};
  const client = {id, name, account, color: eq.color, hat: eq.hat, skin: eq.skin};
  let room = null;
  ws.on('message', raw => {
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (m.t === 'join' && !room) { room = findRoom(m.room ? String(m.room).slice(0, 8).replace(/[^A-Za-z0-9]/g, '') : null); room.add(ws, client); }
    else if (m.t === 'in' && room && Array.isArray(m.i)) room.match.setInput(id, m.i.length > 5 ? {mx: m.i[0], mz: m.i[1], jump: m.i[2], punch: m.i[3], gl: m.i[5], gr: m.i[6], ap: m.i[7], aw: m.i[8]} : {mx: m.i[0], mz: m.i[1], jump: m.i[2], punch: m.i[3], grab: m.i[4]});
    else if (m.t === 'ping') ws.send(JSON.stringify({t: 'pong', c: m.c}));
  });
  ws.on('close', () => { if (room) room.remove(ws); });
});

server.listen(PORT, () => {
  console.log(`Universal Beasts server on ${PUBLIC_URL} (port ${PORT})`);
  if (!DISCORD_CLIENT_ID) console.log('Discord login disabled: set DISCORD_CLIENT_ID / DISCORD_CLIENT_SECRET / PUBLIC_URL');
  console.log(`Discord redirect URI to register: ${REDIRECT_URI}`);
});
