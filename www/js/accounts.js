// Accounts on Supabase: username + password sign-in, profile (coins, items, wins) and the shop.
// Supabase Auth needs an email, so each username maps to a private placeholder address that is never mailed.
const cfg = window.UB_SUPABASE;
export const sb = cfg && window.supabase ? window.supabase.createClient(cfg.url, cfg.key, {
  auth: {persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: 'ub_auth'},
  realtime: {params: {eventsPerSecond: 40}},
}) : null;
export const hasSupabase = !!sb;
const emailFor = u => `${u.toLowerCase()}@players.universalbeasts.app`;
const USERNAME_RE = /^[A-Za-z0-9_]{3,16}$/;

const friendly = m => /permission denied/i.test(m)
  ? 'The Supabase database is missing a permission. Run supabase/fix_permissions.sql in Supabase → SQL Editor, then try again.' : m;
const profileOut = p => p && {id: p.id, username: p.username, coins: p.coins, wins: p.wins, rounds: p.rounds, owned: p.owned, equipped: p.equipped,
  owner: p.role === 'owner', banned: !!p.banned};
async function myProfile() {
  const {data: {session}} = await sb.auth.getSession();
  if (!session) return null;
  const {data, error} = await sb.from('profiles').select('*').eq('id', session.user.id).maybeSingle();
  if (error) throw new Error(friendly(error.message));
  if (!data) throw new Error('Logged in, but your profile is missing. Run supabase/fix_permissions.sql in the Supabase SQL Editor.');
  if (data.banned) { await sb.auth.signOut(); throw new Error('This account is banned.'); }
  return profileOut(data);
}
async function rpc(fn, args) {
  const {data, error} = await sb.rpc(fn, args);
  if (error) throw new Error(friendly(error.message).replace(/^[^:]*exception:\s*/i, '') || 'Request failed');
  return profileOut(Array.isArray(data) ? data[0] : data);
}
export const accounts = {
  me: myProfile,
  async register(username, password) {
    if (!USERNAME_RE.test(username)) throw new Error('Username: 3-16 letters, numbers or _');
    if (password.length < 6) throw new Error('Password must be at least 6 characters');
    const {data: taken} = await sb.from('profiles').select('id').ilike('username', username.replace(/_/g, '\\_')).limit(1);
    if (taken && taken.length) throw new Error('That username is taken');
    const {data, error} = await sb.auth.signUp({email: emailFor(username), password, options: {data: {username}}});
    if (error) throw new Error(/registered|exists/i.test(error.message) ? 'That username is taken'
      : /database error/i.test(error.message) ? 'Supabase could not save the account. Re-run supabase/schema.sql in the SQL Editor.' : friendly(error.message));
    if (!data.session) throw new Error('Account made, but Supabase wants email confirmation. Turn off "Confirm email" in Supabase → Authentication → Email.');
    return {profile: await myProfile()};
  },
  async login(username, password) {
    const {error} = await sb.auth.signInWithPassword({email: emailFor(username.trim()), password});
    if (error) throw new Error(/invalid/i.test(error.message) ? 'Wrong username or password' : error.message);
    return {profile: await myProfile()};
  },
  async logout() { await sb.auth.signOut(); },
  buy: item => rpc('buy_item', {item}),
  equip: eq => { const [slot, item] = Object.entries(eq)[0]; return rpc('equip_item', {slot, item}); },
  reward: won => rpc('claim_reward', {won: !!won}),
  // owner only (the database refuses everyone else)
  adminCoins: (target, amount) => rpc('admin_give_coins', {target, amount: Math.round(amount)}),
  adminUnlockAll: target => rpc('admin_unlock_all', {target}),
  adminBan: (target, ban) => rpc('admin_set_banned', {target, ban: !!ban}),
  async adminSign(msg) { const {data, error} = await sb.rpc('admin_sign', {msg}); if (error) throw new Error(error.message); return data; },
  async adminCheck(msg, sig) { const {data, error} = await sb.rpc('admin_check', {msg, sig}); return !error && data === true; },
};
