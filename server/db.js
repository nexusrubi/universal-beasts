// Tiny JSON-file database: accounts (Discord-linked) and login sessions.
// Good for a small game server; swap for Postgres/SQLite if you outgrow it.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {DEFAULT_OWNED, DEFAULT_EQUIPPED} from '../www/shared/items.js';

const DIR = process.env.DATA_DIR || path.resolve('data');
const FILE = path.join(DIR, 'db.json');
fs.mkdirSync(DIR, {recursive: true});
let data = {accounts: {}, sessions: {}};
try { data = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch {}

let saveTimer = null;
function save() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    const tmp = FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(data));
    fs.renameSync(tmp, FILE);              // atomic replace
  }, 500);
}

const SESSION_MS = 1000 * 60 * 60 * 24 * 30;

export function upsertDiscordAccount(discordUser) {
  const id = 'd' + discordUser.id;
  let a = data.accounts[id];
  if (!a) {
    a = data.accounts[id] = {
      id, discordId: discordUser.id, username: null, coins: 100, wins: 0, rounds: 0,
      owned: [...DEFAULT_OWNED], equipped: {...DEFAULT_EQUIPPED}, created: Date.now(),
    };
  }
  a.discordName = discordUser.global_name || discordUser.username;
  a.avatar = discordUser.avatar ? `https://cdn.discordapp.com/avatars/${discordUser.id}/${discordUser.avatar}.png?size=128` : null;
  save();
  return a;
}
export function createSession(accountId) {
  const token = crypto.randomBytes(32).toString('hex');
  data.sessions[token] = {accountId, expires: Date.now() + SESSION_MS};
  save();
  return token;
}
export function accountForToken(token) {
  if (!token) return null;
  const s = data.sessions[token];
  if (!s) return null;
  if (s.expires < Date.now()) { delete data.sessions[token]; save(); return null; }
  const a = data.accounts[s.accountId]; if (!a) return null;
  // migrate accounts made before newer default items existed
  for (const id of DEFAULT_OWNED) if (!a.owned.includes(id)) a.owned.push(id);
  a.equipped = {...DEFAULT_EQUIPPED, ...a.equipped};
  return a;
}
export function deleteSession(token) { delete data.sessions[token]; save(); }
export function usernameTaken(name, exceptId) {
  const n = name.toLowerCase();
  return Object.values(data.accounts).some(a => a.id !== exceptId && a.username && a.username.toLowerCase() === n);
}
export function update(account, fn) { fn(account); save(); return account; }
export function publicProfile(a) {
  return {id: a.id, username: a.username, discordName: a.discordName, avatar: a.avatar, coins: a.coins,
          wins: a.wins, rounds: a.rounds, owned: a.owned, equipped: a.equipped};
}
