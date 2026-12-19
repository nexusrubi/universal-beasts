// Server address, Discord login, account API and the online game connection.
const cap = window.Capacitor;
export const isNative = !!(cap && cap.isNativePlatform && cap.isNativePlatform());
export function serverBase() {
  const s = (window.UB_CONFIG && window.UB_CONFIG.server) || '';
  if (s) return s.replace(/\/$/, '');
  if (!isNative && location.protocol.startsWith('http')) return location.origin;
  return '';
}
let token = localStorage.getItem('ub_token') || null;
export const getToken = () => token;
export function setToken(t) { token = t; if (t) localStorage.setItem('ub_token', t); else localStorage.removeItem('ub_token'); }

// a token can arrive on the URL (web) or through the app's deep link (native)
export function captureTokenFromUrl() {
  const u = new URL(location.href), t = u.searchParams.get('token');
  if (t) { setToken(t); u.searchParams.delete('token'); history.replaceState(null, '', u.pathname + u.search + u.hash); return true; }
  return false;
}
export function onDeepLinkLogin(cb) {
  const App = cap && cap.Plugins && cap.Plugins.App;
  if (!App) return;
  App.addListener('appUrlOpen', ({url}) => {
    try {
      const t = new URL(url).searchParams.get('token');
      if (t) { setToken(t); const B = cap.Plugins.Browser; if (B) B.close().catch(() => {}); cb(); }
    } catch {}
  });
}
export async function loginWithDiscord() {
  const base = serverBase(); if (!base) throw new Error('No server configured');
  if (isNative) {
    const url = `${base}/auth/discord?platform=app`;
    const B = cap.Plugins.Browser;
    if (B) await B.open({url}); else window.open(url, '_system');
  } else location.href = `${base}/auth/discord?platform=web`;
}

async function call(path, body) {
  const base = serverBase(); if (!base) throw new Error('offline');
  const r = await fetch(base + path, {method: body ? 'POST' : 'GET',
    headers: {'Content-Type': 'application/json', ...(token ? {Authorization: 'Bearer ' + token} : {})},
    body: body ? JSON.stringify(body) : undefined});
  const data = await r.json().catch(() => ({}));
  if (r.status === 401) { setToken(null); }
  if (!r.ok) throw Object.assign(new Error(data.error || 'Request failed'), {status: r.status});
  return data;
}
export const api = {
  config: () => call('/api/config'),
  me: () => call('/api/me'),
  setUsername: username => call('/api/username', {username}),
  buy: item => call('/api/buy', {item}),
  equip: eq => call('/api/equip', eq),
  logout: () => call('/api/logout', {}),
  register: (username, password) => call('/api/register', {username, password}),
  login: (username, password) => call('/api/login', {username, password}),
};

// Online session: receives snapshots and interpolates them ~110 ms in the past.
export class Online {
  constructor({room, onEvent, onReward, onWelcome, onClose, color, skin}) {
    const base = serverBase().replace(/^http/, 'ws');
    const q = new URLSearchParams(); if (token) q.set('token', token); if (color) q.set('color', color); if (skin) q.set('skin', skin);
    this.ws = new WebSocket(`${base}/ws?${q}`);
    this.snaps = []; this.offset = null; this.id = null; this.room = null; this.ping = 0;
    this.ws.onopen = () => { this.ws.send(JSON.stringify({t: 'join', room: room || null})); this.pinger = setInterval(() => this.send({t: 'ping', c: performance.now()}), 2000); };
    this.ws.onmessage = ev => {
      const m = JSON.parse(ev.data);
      if (m.t === 'snap') {
        const now = performance.now(), off = now - m.s.t;
        this.offset = this.offset === null ? off : Math.min(off, this.offset + .5);   // track fastest arrival, drift slowly
        this.snaps.push(m.s); if (this.snaps.length > 40) this.snaps.shift();
      } else if (m.t === 'welcome') { this.id = m.id; this.room = m.room; onWelcome && onWelcome(m); }
      else if (m.t === 'ev') onEvent && onEvent(m);
      else if (m.t === 'reward') onReward && onReward(m);
      else if (m.t === 'pong') this.ping = Math.round(performance.now() - m.c);
    };
    this.ws.onclose = () => { clearInterval(this.pinger); onClose && onClose(); };
    this.lastInput = '';
  }
  send(o) { if (this.ws.readyState === 1) this.ws.send(JSON.stringify(o)); }
  sendInput(i) {
    const arr = [+i.mx.toFixed(2), +i.mz.toFixed(2), i.jump ? 1 : 0, i.punch ? 1 : 0, (i.gl || i.gr) ? 1 : 0, i.gl ? 1 : 0, i.gr ? 1 : 0, +(i.ap || 0).toFixed(2), +(i.aw || 0).toFixed(2)], s = arr.join();
    const now = performance.now();
    if (s !== this.lastInput || now - (this.lastSent || 0) > 250) { this.send({t: 'in', i: arr}); this.lastInput = s; this.lastSent = now; }
  }
  // returns {snap, alpha, next} for the current render time
  sample() {
    if (!this.snaps.length) return null;
    const rt = performance.now() - this.offset - 110;
    const S = this.snaps;
    let i = S.length - 1; while (i > 0 && S[i - 1].t > rt) i--;
    if (i === 0 || S[i].t <= rt) return {a: S[S.length - 1], b: null, alpha: 0};
    const a = S[i - 1], b = S[i];
    return {a, b, alpha: Math.max(0, Math.min(1, (rt - a.t) / (b.t - a.t)))};
  }
  close() { try { this.ws.close(); } catch {} }
}
