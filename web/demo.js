// Sirf ?demo=1 ke liye: banawati data, asli PCs ka nahi.
let sd = 77; const rnd = () => (sd = sd * 16807 % 2147483647) / 2147483647, M = 6e4, now = Date.now(), iso = t => new Date(t).toISOString();
const NAMES = ['Main Desktop', 'Office PC 2', 'Laptop 1', 'Laptop 2'], CH = ['Channel A', 'Channel B', 'Channel C'];
const T = ['Missed three court dates', 'Plea deal turned down', 'Caught on the hotline record', 'Bond raised at the hearing', 'Drug test before the judge', 'The deal he signed', 'Late to his own hearing'];
const ST = ['download', 'script', 'voice', 'render'], VR = ['2026.12.23.39', '2026.12.23.39', '2026.12.21.31', '2026.12.21.31'];
const P = NAMES.map((name, i) => ({ id: 'p' + i, name, version: VR[i], os: 'Windows 11', last_seen: iso(now - (i === 3 ? 125 : .3) * M) }));
const V = [], E = {};
const make = (p, a, len, status, n = 4, w = [.12, .28, .11, .49]) => {
  const id = 'v' + V.length; let t = a; const ev = [{ at: iso(a), type: 'video_start', message: `H-Labs v${VR[p]} on ${NAMES[p]}` }], stages = [];
  for (let k = 0; k < n; k++) { const e = t + len * w[k] / (n < 4 ? w.slice(0, n).reduce((x, y) => x + y) : 1), last = k === n - 1; stages.push({ s: ST[k], a: iso(t), b: last && status === 'running' ? null : iso(e) }); ev.push({ at: iso(t), type: 'stage_start', stage: ST[k] }); if (!last || status === 'done') ev.push({ at: iso(e), type: 'stage_end', stage: ST[k] }); t = e }
  const why = 'TimeoutError: voice service did not answer in 30 s';
  if (status === 'stuck') for (let k = 1; k < 4; k++) ev.push({ at: iso(t), type: 'try_failed', stage: 'voice', message: why });
  if (status === 'done') ev.push({ at: iso(t), type: 'video_done' });
  E[id] = ev; V.push({ id, pc_id: 'p' + p, title: T[V.length % 7] + ', case ' + (301 + V.length), channel: CH[V.length % 3], status, started_at: iso(a), ended_at: status === 'running' ? null : iso(t), stages, attempts: status === 'stuck' ? 3 : 0,
    cause: status === 'stuck' ? why : null, cause_kind: status === 'stuck' ? 'service' : null, error_key: status === 'stuck' ? 'k1' : null, ai_cost: .1 + rnd() * .14, voice_chars: Math.round(6000 + rnd() * 5000), version: VR[p], updated_at: iso(t) });
};
for (let p = 0; p < 4; p++) { let t = now - 7 * 1440 * M + rnd() * 200 * M; const end = now - [40, 25, 75, 125][p] * M; for (;;) { const l = (14 + rnd() * 26) * [1, .8, 1.5, 2][p] * M; if (t + l > end) break; make(p, t, l, 'done'); t += l + (15 + rnd() * [80, 90, 170, 260][p]) * M } }
make(0, now - 24 * M, 20 * M, 'running'); make(1, now - 6 * M, 5 * M, 'running', 2);
make(2, now - 62 * M, 16 * M, 'stuck', 3); make(1, now - 23 * M, 14 * M, 'stuck', 3);
const wait = x => Promise.resolve(x);
export const pcs = () => { for (const p of P.slice(0, 3)) p.last_seen = iso(Date.now()); return wait(P) }, videos = s => wait(s ? [] : V);
export const settings = () => wait({ voice_usd_per_1000_chars: .006, daily_target: 3, ready_by_hour: 15 }), events = id => wait(E[id]);
export const samples = (pc, from, to) => { const o = []; for (let t = +new Date(from); t < Math.min(+new Date(to), now); t += 2 * M) { const v = V.find(v => v.pc_id === pc && +new Date(v.started_at) <= t && t < (v.ended_at ? +new Date(v.ended_at) : now)), g = v?.stages.findLast(s => +new Date(s.a) <= t), k = ST.indexOf(g?.s), w = 6 * Math.sin(t / 9e5) + 4 * Math.sin(t / 3e5); if (pc === 'p3' && t > now - 125 * M) break; o.push({ at: iso(t), cpu: Math.max(2, [5, 18, 34, 22, 68][k + 1] + w), encoder: Math.max(1, [2, 4, 3, 5, 82][k + 1] + w) }) } return wait(o) };
export const pcKey = () => wait('hlp_demo_asli_key_nahi'), save = () => wait();
