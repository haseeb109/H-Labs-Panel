// Supabase se baat, bina kisi library ke.
import { SUPABASE_URL as U, SUPABASE_PUBLIC_KEY as K } from './config.js';
export const configured = !!(U && K);
let S = null; try { S = JSON.parse(localStorage.getItem('hlp')) } catch {}
const keep = s => { S = s; s ? localStorage.setItem('hlp', JSON.stringify(s)) : localStorage.removeItem('hlp') };
export const signedIn = () => !!S;
export const logout = () => keep(null);
const auth = async (grant, body) => {
  const r = await fetch(`${U}/auth/v1/token?grant_type=${grant}`, { method: 'POST', headers: { apikey: K, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  if (!r.ok) { const e = new Error('login'); e.status = r.status; throw e }
  const d = await r.json(); keep({ a: d.access_token, r: d.refresh_token, x: Date.now() + d.expires_in * 1000 });
};
export const login = (email, password) => auth('password', { email, password });
let renewing = null;
const renew = () => renewing ??= auth('refresh_token', { refresh_token: S.r })
  .catch(e => { if (e.status >= 400 && e.status < 500 && e.status !== 429) keep(null); throw e }).finally(() => renewing = null);
const call = async (path, opt = {}, again = true) => {
  if (S && S.x < Date.now() + 60e3) await renew();
  if (!S) throw new Error('login');
  const r = await fetch(`${U}/rest/v1/${path}`, { ...opt, headers: { apikey: K, authorization: 'Bearer ' + S.a, 'content-type': 'application/json', ...opt.headers } });
  if (r.status === 401 && again) { await renew(); return call(path, opt, false) }
  if (!r.ok) throw new Error('server ' + r.status);
  return r.status === 204 ? null : r.json();
};
const all = async path => { const o = []; for (let n = 0; ; n += 1000) { const p = await call(`${path}&limit=1000&offset=${n}`); o.push(...p); if (p.length < 1000) return o } };
const q = encodeURIComponent;
export const isAdmin = () => call('rpc/is_panel_admin', { method: 'POST', body: '{}' });
export const pcs = () => call('pcs?select=id,name,version,os,last_seen&order=name');
export const settings = async () => (await call('settings?select=voice_usd_per_1000_chars,daily_target,ready_by_hour'))[0];
export const videos = since => all(`videos?select=*&${since ? 'updated_at=gte.' + q(since) + '&' : ''}order=updated_at,id`);
export const samples = (pc, from, to) => all(`samples?select=at,cpu,encoder&pc_id=eq.${pc}&at=gte.${q(from)}&at=lt.${q(to)}&order=at`);
export const events = id => all(`events?select=at,type,stage,message&video_id=eq.${id}&order=at,id`);
export const pcKey = name => call('rpc/hl_pc_key', { method: 'POST', body: JSON.stringify({ p_name: name }) });
export const save = s => call('settings?id=eq.1', { method: 'PATCH', headers: { prefer: 'return=minimal' }, body: JSON.stringify(s) });
