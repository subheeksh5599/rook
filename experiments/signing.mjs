// Sends generated ASL clips through one live Sign-Speak session and times every step.
// Usage: npm run check:signing -- [final model] [interim model]
import http from 'node:http';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { chromium } from 'playwright-core';
try { process.loadEnvFile('.env'); } catch {}
const key = process.env.SIGN_SPEAK_API_KEY;
if (!key) throw new Error('SIGN_SPEAK_API_KEY is not set');
const [model = 'iris.5.glance', interim = 'iris.5.glimpse'] = process.argv.slice(2);
const only = process.env.CLIPS?.split(',');
const api = (path, body) => fetch('https://api.sign-speak.com/v1' + path, { method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const sayings = { a: "Can I have your date of birth, please?", b: "We have Tuesday at 3 PM. Would that work?", c: "Your confirmation number is 4 7 1 9." };
await mkdir('experiments/out', { recursive: true });
const speech = {};
for (const k in sayings) {
  const r = await api('/audio/speech', { input: sayings[k], voice: 'default-male' });
  if (!r.ok) throw new Error(await r.text());
  await writeFile(`experiments/out/${k}.mp3`, Buffer.from(await r.arrayBuffer()));
  speech[k] = `/experiments/out/${k}.mp3`;
}
const s = await api('/realtime/client_secrets', { session: { modalities: ['slr', 'asr', 'slg'], slr: { model, interim: { model: interim, rate_hz: 3 }, fps: 30 }, asr: { model: 'asr.1' }, slg: { model: 'slg.3.md', avatar: 'v2-subject-2' } } });
const secret = await s.json();
if (!s.ok) throw new Error(JSON.stringify(secret));
const types = { html: 'text/html', mp4: 'video/mp4', mp3: 'audio/mpeg' };
const srv = http.createServer(async (q, r) => {
  try { const p = new URL(q.url, 'http://x').pathname; if (!/^\/(assets|experiments)\/[\w./-]+$/.test(p) || p.includes('..')) throw 0; const b = await readFile('.' + p); r.writeHead(200, { 'Content-Type': types[p.split('.').pop()] ?? 'application/octet-stream' }); r.end(b); } catch { r.writeHead(404); r.end(); }
}).listen(0);
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio'] });
try {
  const page = await browser.newPage();
  page.on('console', m => console.error(m.text()));
  page.on('pageerror', e => console.error('page error', e.message));
  await page.goto(`http://localhost:${srv.address().port}/experiments/signing.html`);
  await page.waitForFunction('window.ready');
  const all = JSON.parse(await readFile('assets/clips/clips.json', 'utf8'));
  const clips = only ? Object.fromEntries(only.map(k => [k, all[k]])) : all;
  const out = await page.evaluate(a => window.run(a), { secret: secret.client_secret.value, ice: secret.ice_servers, clips, speech, sayings });
  delete out.location;
  await writeFile(`experiments/out/signing-${model}.json`, JSON.stringify({ model, interim, at: new Date().toISOString(), ...out }, null, 2));
  console.log(JSON.stringify(out, null, 1));
} finally { await browser.close(); srv.close(); }
