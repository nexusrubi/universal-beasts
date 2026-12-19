// Online play over Supabase Realtime (no game server needed).
// Everyone in a room joins one Realtime channel. The player who has been there longest is the HOST:
// their phone runs the physics (the same Match as offline) and broadcasts snapshots; the others send inputs.
// If the host leaves, the next-oldest player takes over and a new round starts.
import {sb, accounts} from './accounts.js';
import {Match, DT} from '../shared/sim.js';

const SNAP_HZ = 12, ROOM_MAX = 8, DELAY = 190;           // ms of interpolation delay on guests
const rid = () => Math.random().toString(36).slice(2, 10);
const code5 = () => Math.random().toString(36).slice(2, 7).toUpperCase();
const enc = i => [+i.mx.toFixed(2), +i.mz.toFixed(2), i.jump ? 1 : 0, i.punch ? 1 : 0, i.gl ? 1 : 0, i.gr ? 1 : 0, +(i.ap || 0).toFixed(2), +(i.aw || 0).toFixed(2)];
const dec = a => ({mx: a[0], mz: a[1], jump: !!a[2], punch: !!a[3], gl: !!a[4], gr: !!a[5], ap: a[6], aw: a[7]});

export class RtOnline {
  constructor({room, name, color, hat, skin, owner = false, onEvent, onWelcome, onClose, onHost}) {
    this.rt = true; this.id = 'p' + rid(); this.me = {id: this.id, name, color, hat, skin, joined: Date.now()};
    this.owner = owner; this.kicked = new Set(); this.usedSigs = new Set();
    this.cb = {onEvent, onWelcome, onClose, onHost};
    this.snaps = []; this.offset = null; this.ping = 0; this.hostId = null; this.match = null; this.acc = 0; this.closed = false;
    this.lastInput = ''; this.lastSent = 0;
    this.private = !!room;
    this.start(room).catch(e => { console.error(e); this.fail(); });
  }
  async start(room) {
    if (!room) room = await this.findPublicRoom();
    this.room = room;
    const ch = this.ch = sb.channel('ubroom:' + room, {config: {broadcast: {self: false, ack: false}, presence: {key: this.id}}});
    ch.on('presence', {event: 'sync'}, () => this.onPresence());
    ch.on('broadcast', {event: 'snap'}, ({payload}) => this.onSnap(payload));
    ch.on('broadcast', {event: 'ev'}, ({payload}) => { if (!this.isHost) this.cb.onEvent && this.cb.onEvent(payload); });
    ch.on('broadcast', {event: 'in'}, ({payload}) => { if (this.isHost && this.match && !this.kicked.has(payload.id)) this.match.setInput(payload.id, dec(payload.i)); });
    ch.on('broadcast', {event: 'adm'}, ({payload}) => this.onAdmin(payload));
    ch.on('broadcast', {event: 'kick'}, ({payload}) => { if (payload.id === this.id) { this.kickedMe = true; this.fail(); } });
    ch.subscribe(async status => {
      if (status === 'SUBSCRIBED') {
        await ch.track(this.me);
        this.cb.onWelcome && this.cb.onWelcome({id: this.id, room, private: this.private});
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') this.fail();
    });
  }
  // Quick match: look at the lobby for public rooms with space, otherwise open a new one.
  async findPublicRoom() {
    const lobby = this.lobby = sb.channel('ub-lobby', {config: {presence: {key: this.id}}});
    await new Promise(ok => { lobby.subscribe(s => { if (s === 'SUBSCRIBED') ok(); }); setTimeout(ok, 4000); });
    await new Promise(ok => setTimeout(ok, 1200));            // let presence sync
    const rooms = Object.values(lobby.presenceState()).flat().filter(r => r.room && r.n < ROOM_MAX && Date.now() - r.at < 20000);
    rooms.sort((a, b) => b.n - a.n);
    return rooms.length ? rooms[0].room : code5();
  }
  members() { return Object.values(this.ch.presenceState()).map(a => a[0]).filter(Boolean); }
  onPresence() {
    const ms = this.members();
    if (!ms.length) return;
    ms.sort((a, b) => a.joined - b.joined || (a.id < b.id ? -1 : 1));
    const host = ms[0].id;
    if (host !== this.hostId) {
      this.hostId = host; this.snaps = []; this.offset = null;
      if (host === this.id) this.becomeHost(); else this.match = null;
      this.cb.onHost && this.cb.onHost(host === this.id);
      if (this.owner && host !== this.id) setTimeout(() => this.admin('badge'), 800);   // show the owner's hammer to the new host
    }
    if (this.isHost && this.match) {                          // keep the match's players in step with who is here
      const ids = new Set(ms.map(m => m.id));
      for (const p of this.match.players.slice()) if (!p.bot && !ids.has(p.id)) this.match.removePlayer(p.id);
      for (const m of ms) if (!this.kicked.has(m.id) && !this.match.players.some(p => p.id === m.id))
        this.match.addPlayer({id: m.id, name: m.name, color: m.color, hat: m.hat, skin: m.skin, owner: m.id === this.id && this.owner});
      this.advertise(ms.length);
    }
  }
  get isHost() { return this.hostId === this.id; }
  becomeHost() {
    this.match = new Match({arena: Math.floor(Math.random() * 4), minPlayers: 4, onEvent: e => {
      this.cb.onEvent && this.cb.onEvent(e);
      if (e.e !== 'step') this.ch.send({type: 'broadcast', event: 'ev', payload: e});   // footsteps stay local (saves messages)
    }});
    this.match.timer = .5;
    this.acc = 0; this.snapAcc = 0;
  }
  advertise(n) {
    if (this.private) return;
    if (!this.lobby) { this.lobby = sb.channel('ub-lobby', {config: {presence: {key: this.id}}}); this.lobby.subscribe(); }
    const now = Date.now();
    if (now - (this.lastAd || 0) < 5000 && n === this.lastN) return;
    this.lastAd = now; this.lastN = n;
    this.lobby.track({room: this.room, n, at: now}).catch(() => {});
  }
  // called every frame from the game loop
  update(dt) {
    if (!this.isHost || !this.match) return;
    this.acc += dt; let n = 0;
    while (this.acc >= DT && n++ < 6) { this.match.step(); this.acc -= DT; }
    const snap = this.match.snapshot();
    this.snaps = [snap];
    this.snapAcc += dt;
    if (this.snapAcc >= 1 / SNAP_HZ) { this.snapAcc = 0; this.ch.send({type: 'broadcast', event: 'snap', payload: snap}); }
    if (performance.now() - (this.lastAdTick || 0) > 5000) { this.lastAdTick = performance.now(); this.advertise(this.members().length); }
  }
  onSnap(s) {
    if (this.isHost) return;
    const now = performance.now(), off = now - s.t;
    if (this.offset === null || off < this.offset - 1500) { this.offset = off; this.snaps = []; }
    else this.offset = Math.min(off, this.offset + .5);
    this.snaps.push(s); if (this.snaps.length > 30) this.snaps.shift();
    this.ping = Math.max(0, Math.round(off - this.offset));
  }
  sendInput(i) {
    if (this.isHost) { if (this.match) this.match.setInput(this.id, i); return; }
    if (!this.ch || !this.hostId) return;
    const arr = enc(i), s = arr.join(), now = performance.now();
    if ((s !== this.lastInput && now - this.lastSent > 60) || now - this.lastSent > 500) {
      this.ch.send({type: 'broadcast', event: 'in', payload: {id: this.id, i: arr}}); this.lastInput = s; this.lastSent = now;
    }
  }
  sample() {
    if (!this.snaps.length) return null;
    if (this.isHost) return {a: this.snaps[0], b: null, alpha: 0};
    const rt = performance.now() - this.offset - DELAY, S = this.snaps;
    let i = S.length - 1; while (i > 0 && S[i - 1].t > rt) i--;
    if (i === 0 || S[i].t <= rt) return {a: S[S.length - 1], b: null, alpha: 0};
    const a = S[i - 1], b = S[i];
    return {a, b, alpha: Math.max(0, Math.min(1, (rt - a.t) / (b.t - a.t)))};
  }
  // owner commands: signed by the database, checked by the database on the host's side, used once, 60 s at most
  async admin(cmd, arg) {
    if (!this.owner || !this.ch) return false;
    if (this.isHost) return this.applyAdmin(this.id, cmd, arg);
    const msg = JSON.stringify({r: this.room, c: cmd, a: arg === undefined ? null : arg, f: this.id, t: Date.now(), n: rid()});
    const sig = await accounts.adminSign(msg);
    this.ch.send({type: 'broadcast', event: 'adm', payload: {msg, sig}});
    return true;
  }
  async onAdmin({msg, sig} = {}) {
    if (!this.isHost || !this.match || typeof msg !== 'string' || typeof sig !== 'string' || this.usedSigs.has(sig)) return;
    let m; try { m = JSON.parse(msg); } catch { return; }
    if (m.r !== this.room || Math.abs(Date.now() - m.t) > 60000) return;
    this.usedSigs.add(sig);
    if (!(await accounts.adminCheck(msg, sig))) return;
    this.applyAdmin(m.f, m.c, m.a);
  }
  applyAdmin(from, cmd, arg) {
    if (!this.match) return false;
    if (cmd === 'kick') { this.kicked.add(arg); this.ch.send({type: 'broadcast', event: 'kick', payload: {id: arg}}); }
    return this.match.admin(from, cmd, arg);
  }
  fail() { if (this.closed) return; this.close(); this.cb.onClose && this.cb.onClose(); }
  close() {
    this.closed = true;
    for (const c of [this.ch, this.lobby]) if (c) try { sb.removeChannel(c); } catch {}
    this.ch = this.lobby = null; this.match = null;
  }
}
