// Poora raasta: asli Postgres + PostgREST (jo Supabase chalata hai) + asli browser. Sirf login server naqli hai.
// Chalane ka tareeqa: POSTGREST=/path/to/postgrest node tests/e2e.cjs
const { execFileSync: x, spawn } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path'), http = require('http'), crypto = require('crypto'), assert = require('assert');
const { chromium } = require('playwright');
const root = path.join(__dirname, '..'), bin = '/usr/lib/postgresql/' + fs.readdirSync('/usr/lib/postgresql').at(-1) + '/bin/', D = fs.mkdtempSync(path.join(os.tmpdir(), 'hlp-'));
const su = process.getuid() === 0, run = (c, a) => su ? x('runuser', ['-u', 'postgres', '--', c, ...a], { stdio: ['ignore', 'pipe', 'inherit'] }) : x(c, a);
const secret = 'x'.repeat(40), b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = sub => { const h = b64({ alg: 'HS256', typ: 'JWT' }) + '.' + b64({ role: 'authenticated', sub, exp: 4e9 }); return h + '.' + crypto.createHmac('sha256', secret).update(h).digest('base64url') };
const ME = '00000000-0000-0000-0000-000000000001', OTHER = '00000000-0000-0000-0000-000000000002';
let pr, srv, br;
(async () => { try {
  if (su) x('chown', ['postgres', D]);
  run(bin + 'initdb', ['-A', 'trust', '-D', D + '/d']); run(bin + 'pg_ctl', ['-D', D + '/d', '-w', '-l', D + '/log', '-o', `-k ${D} -p 54329 -c listen_addresses=127.0.0.1`, 'start']);
  const sql = q => x('psql', ['-h', '127.0.0.1', '-p', '54329', '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-qAt', '-c', q], { stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();
  sql(`create role anon; create role authenticated; create role authenticator login noinherit; grant anon, authenticated to authenticator; create schema auth; grant usage on schema auth to anon, authenticated;
    create function auth.uid() returns uuid language sql stable as $$ select (nullif(current_setting('request.jwt.claims', true),'')::json->>'sub')::uuid $$;
    alter default privileges in schema public grant all on tables to anon, authenticated; alter default privileges in schema public grant execute on functions to anon, authenticated;`);
  sql(fs.readFileSync(root + '/supabase/schema.sql', 'utf8')); sql(`insert into panel_admins values ('${ME}')`);
  pr = spawn(process.env.POSTGREST, [], { env: { ...process.env, PGRST_DB_URI: 'postgres://authenticator@127.0.0.1:54329/postgres', PGRST_DB_SCHEMAS: 'public', PGRST_DB_ANON_ROLE: 'anon', PGRST_JWT_SECRET: secret, PGRST_SERVER_PORT: '54330', PGRST_DB_MAX_ROWS: '1000' }, stdio: 'ignore' });
  srv = http.createServer((q, s) => { let b = []; q.on('data', c => b.push(c)); q.on('end', async () => { b = Buffer.concat(b);
    if (q.url.startsWith('/auth/')) { const d = JSON.parse(b), ok = d.refresh_token || d.password === 'theek'; s.writeHead(ok ? 200 : 400, { 'content-type': 'application/json' }); return s.end(JSON.stringify(ok ? { access_token: jwt(d.email?.startsWith('other') ? OTHER : ME), refresh_token: 'r', expires_in: 3600 } : {})) }
    if (q.url.startsWith('/rest/v1/')) { const h = { 'content-type': 'application/json' }; if (q.headers.authorization) h.authorization = q.headers.authorization; if (q.headers.prefer) h.prefer = q.headers.prefer; const r = await fetch('http://127.0.0.1:54330/' + q.url.slice(9), { method: q.method, headers: h, body: b.length ? b : undefined }); s.writeHead(r.status, { 'content-type': 'application/json' }); return s.end(Buffer.from(await r.arrayBuffer())) }
    const f = q.url.split('?')[0].slice(1) || 'index.html'; if (f === 'config.js') { s.writeHead(200, { 'content-type': 'text/javascript' }); return s.end(`export const SUPABASE_URL='http://localhost:54331',SUPABASE_PUBLIC_KEY='pub'`) }
    try { const c = fs.readFileSync(path.join(root, 'web', path.basename(f))); s.writeHead(200, { 'content-type': { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html' }[path.extname(f)] ?? 'text/plain' }); s.end(c) } catch { s.writeHead(404); s.end() } }) }).listen(54331);
  for (let i = 0; i < 50; i++) { try { if ((await fetch('http://127.0.0.1:54330/')).ok) break } catch {} await new Promise(r => setTimeout(r, 100)) }
  br = await chromium.launch(); const p = await br.newPage({ viewport: { width: 1280, height: 900 } }), errs = []; p.on('pageerror', e => errs.push(e.message)); let alerted = false; p.on('dialog', d => { alerted = true; d.accept() });
  const login = async (e, w) => { await p.fill('[name=e]', e); await p.fill('[name=p]', w); await p.click('#login button') };
  await p.goto('http://localhost:54331/'); await login('me@x.y', 'ghalat'); await p.waitForSelector('text=Email ya password ghalat hai');
  await login('other@x.y', 'theek'); await p.waitForSelector('text=ijazat nahi');
  await login('me@x.y', 'theek'); await p.waitForSelector('text=Abhi koi PC juda nahi');
  await p.click('main [data-n=pcs]'); await p.fill('[name=n]', 'Test PC'); await p.click('#addpc button'); const key = await p.textContent('code.key'); assert(/^hlp_[0-9a-f]{64}$/.test(key)); await p.click('[data-x]');
  const T = m => new Date(Date.now() - m * 6e4).toISOString(), evil = '<img src=x onerror=alert(1)>';
  const send = ev => fetch('http://localhost:54331/rest/v1/rpc/hl_ingest', { method: 'POST', body: JSON.stringify({ p_key: key, p_events: ev }) }).then(async r => [r.status, await r.json()]);
  const batch = [{ type: 'heartbeat', at: T(1), cpu: 55, encoder: 77, version: '2026.12.23.39', os: 'Windows 11' }, { type: 'video_start', uid: 'a', run: 'r1', at: T(9), title: evil, channel: 'Channel A' }, { type: 'stage_start', uid: 'b', run: 'r1', at: T(9), stage: 'download' }, { type: 'stage_start', uid: 'c', run: 'r1', at: T(5), stage: 'voice' }, ...[1, 2, 3].map(i => ({ type: 'try_failed', uid: 't' + i, run: 'r1', at: T(4 - i), stage: 'voice', kind: 'service', message: `Timeout ${i} ${evil}` }))];
  assert.deepStrictEqual(await send(batch), [200, { saved: 7, duplicate: 0, rejected: 0 }]); assert.equal((await send(batch))[1].duplicate, 6);
  await p.click('nav [data-n=marhale]'); await p.waitForSelector('text=1 video phansi hui, 1 PC par', { timeout: 20000 }); // khud ba khud, reload ke baghair
  await p.click('.stop button'); await p.waitForSelector('.log .bad >> nth=2'); assert.equal(await p.locator('main img, dialog img').count(), 0); await p.click('[data-x]');
  await p.click('nav [data-n=monitor]'); await p.waitForSelector('text=77% tak gayi'); await p.click('nav [data-n=hafta]'); await p.waitForSelector('.hm');
  await p.click('nav [data-n=pcs]'); await p.fill('[name=r]', '0.01'); await p.click('#cfg button'); await p.waitForSelector('text=Save ho gaya'); assert.equal(sql('select voice_usd_per_1000_chars from settings'), '0.01');
  sql(`insert into videos (pc_id, run, title, started_at, ended_at, status) select id, 'b'||g, 'Bulk '||g, now()-interval '3 days', now()-interval '3 days', 'done' from pcs, generate_series(1,1500) g`);
  await p.goto('http://localhost:54331/#logs'); await p.reload(); await p.waitForSelector('text=1501 videos'); // 1000 se zyada bhi poori aati hain
  assert(!alerted, 'log text chal gaya'); assert.deepStrictEqual(errs, []); console.log('ALL END-TO-END TESTS PASSED');
} catch (e) { console.error(e); process.exitCode = 1 } finally { await br?.close(); srv?.close(); srv?.closeAllConnections(); pr?.kill(); try { run(bin + 'pg_ctl', ['-D', D + '/d', '-m', 'immediate', 'stop']) } catch {} fs.rmSync(D, { recursive: true, force: true }) } })();
