// One whole phone call, recorded: both voices and the caller's screen.
//   node experiments/phone.mjs <camera.mjpeg>                 rehearsal. This file stands in for the phone service, at phone quality and real speed. Free.
//   node experiments/phone.mjs <camera.mjpeg> --ring [number] rings a real phone, once. Without a number it uses PHONE_ALLOWED. A lock file stops a second call.
// Needs Chrome, cloudflared, ffmpeg and, for a rehearsal, the dentist's lines in experiments/out/lines.
import { spawn, spawnSync } from 'node:child_process';
import { generateKeyPairSync } from 'node:crypto';
import { existsSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { Resolver } from 'node:dns/promises';
import http from 'node:http';
import https from 'node:https';
import { chromium } from 'playwright-core';
import { WebSocket } from 'ws';
import { createServer } from '../server/http.ts';
import { digits } from '../server/phone.ts';
import { wav } from '../server/reader.ts';
process.loadEnvFile('.env');
const cam = process.argv[2], real = process.argv[3] === '--ring', number = real ? digits(process.argv[4] ?? process.env.PHONE_ALLOWED ?? '') : '15550100', OUT = `experiments/out/${real ? 'real' : 'rehearsal'}`, LOCK = 'experiments/out/real-call-made';
if (!cam || (real && number.length < 10)) throw new Error('Give a camera file, and a full number with country code after --ring.');
if (real && existsSync(LOCK)) throw new Error('The one real call was already made. Delete experiments/out/real-call-made to allow another.');
await mkdir(OUT, { recursive: true });
const t0 = Date.now(), at = s => console.log(`${((Date.now() - t0) / 1000).toFixed(1)}s`, s), sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (f, what, ms = 40000) => { const e = Date.now() + ms; while (Date.now() < e) { const v = await f(); if (v) return v; await sleep(50); } throw new Error(`waited too long for ${what}`); };
const port = 8790, dns = new Resolver(); dns.setServers(['1.1.1.1', '8.8.8.8']); let tunnel, url, ip;
const lookup = (_h, o, cb) => (o?.all ? cb(null, [{ address: ip, family: 4 }]) : cb(null, ip, 4));
const reach = path => new Promise(r => { const q = https.get(`${url}${path}`, { lookup, timeout: 5000 }, a => { a.resume(); r(a.statusCode); }); q.on('error', () => r(0)); q.on('timeout', () => { q.destroy(); r(0); }); });
/** Free addresses sometimes never come up, so each one is tried from outside before it is used. */
async function goPublic() {
  // LINE_HOST and LINE_SSH use your own server as the public address, through an SSH tunnel. It is steadier than a free address.
  if (process.env.LINE_HOST) { url = `https://${process.env.LINE_HOST}`; tunnel = spawn('ssh', ['-N', '-o', 'BatchMode=yes', '-o', 'ExitOnForwardFailure=yes', '-o', 'ServerAliveInterval=15', '-R', `127.0.0.1:8851:localhost:${port}`, process.env.LINE_SSH]); ip = (await until(() => dns.resolve4(new URL(url).hostname).catch(() => null), 'the address', 20000))[0]; await until(async () => (await reach('/')) === 200, 'the address to answer', 60000); return at('public address works'); }
  for (let n = 1; n <= 4; n++) {
    let log = ''; tunnel = spawn('cloudflared', ['tunnel', '--no-autoupdate', '--protocol', 'http2', '--url', `http://localhost:${port}`]); tunnel.stderr.on('data', d => { log += d; });
    try {
      url = (await until(() => log.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/), 'a public address', 20000))[0]; await until(() => /Registered tunnel connection/.test(log), 'the tunnel', 20000); await sleep(4000);
      ip = (await until(() => dns.resolve4(new URL(url).hostname).catch(() => null), 'the address to exist', 35000))[0]; await until(async () => (await reach('/')) === 200, 'the address to answer', 25000); return at(`public address works (try ${n})`);
    } catch (e) { at(`${e.message}. ${log.match(/ERR.*/)?.[0]?.slice(0, 160) ?? ''} Trying another.`); tunnel.kill(); }
  }
  throw new Error('no public address worked, so nothing was rung');
}

// ---- the recording ----
const them = [], rook = []; let rookEnds = 0, heardAny = 0, picked = 0;
const tap = (from, pcm) => { const now = Date.now(); if (from === 'them') { picked ||= now; heardAny++; them.push([now, pcm]); } if (from === 'rook') { const start = Math.max(now, rookEnds); rookEnds = start + pcm.length / 32; rook.push([start, pcm]); } if (from === 'stop') { for (const r of rook) if (r[0] + r[1].length / 32 > now) r[1] = r[1].subarray(0, Math.max(0, Math.floor((now - r[0]) * 16) * 2)); rookEnds = now; } };
const track = list => { const end = Math.max(0, ...list.map(([t, b]) => t - picked + b.length / 32)), out = Buffer.alloc(Math.ceil(end * 16) * 2 + 2); let next = 0; for (const [t, b] of list) { let p = Math.max(0, Math.round((t - picked) * 16) * 2); if (list === them && Math.abs(p - next) < 32 * 250) p = next; b.copy(out, p); next = p + b.length; } return out; };

const holder = http.createServer((_q, r) => r.end('ok')).listen(port); // something to answer while the address is checked
await goPublic().catch(e => { at(e.message); process.exit(1); }); await new Promise(r => { holder.close(r); holder.closeAllConnections(); });
const events = []; let dialled = null;
const phoneFetch = async (u, o) => {
  if (!real) { if (o.method === 'POST') dialled = JSON.parse(o.body); return new Response('{"uuid":"leg-1"}', { status: 201 }); }
  if (o.method === 'POST') { if (existsSync(LOCK)) throw new Error('refusing a second call'); writeFileSync(LOCK, new Date().toISOString()); dialled = JSON.parse(o.body); }
  const r = await fetch(u, o), body = await r.text(); if (o.method === 'POST') { at(`phone service: ${r.status} ${body.slice(0, 400)}`); if (r.status >= 400 && r.status < 500) rmSync(LOCK); /* refused, so nothing rang */ } return new Response(r.status === 204 ? null : body, { status: r.status });
};
const env = { ...process.env, PUBLIC_URL: url, PHONE_CODE: 'check', PHONE_ALLOWED: number, PHONE_CALLS_PER_DAY: '1' };
if (!real) { env.VONAGE_APPLICATION_ID = 'check'; env.VONAGE_PRIVATE_KEY = generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } }).privateKey; }
const srv = createServer({ key: process.env.SIGN_SPEAK_API_KEY, version: 'phone', phoneFetch, env, tap, phoneSeconds: 240 });
srv.prependListener('request', q => { if (q.url.startsWith('/api/phone/')) { let b = ''; q.on('data', d => { b += d; }); q.on('end', () => { try { const e = JSON.parse(b); events.push(e); at(`event: ${e.status} ${e.to?.startsWith?.('ws') ? '(sound)' : '(phone)'} ${e.reason ?? e.detail ?? ''}`); } catch { /* not ours */ } }); } }); srv.listen(port);

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${cam}`] });
const ctx = await browser.newContext({ viewport: { width: 430, height: 932 }, deviceScaleFactor: 2 }), p = await ctx.newPage(); let feed, ws;
// Films the screen frame by frame at full sharpness.
await mkdir(`${OUT}/frames`, { recursive: true }); for (const f of readdirSync(`${OUT}/frames`)) rmSync(`${OUT}/frames/${f}`); const frames = [], cdp = await ctx.newCDPSession(p);
cdp.on('Page.screencastFrame', f => { const name = `${String(frames.length).padStart(6, '0')}.jpg`; writeFileSync(`${OUT}/frames/${name}`, Buffer.from(f.data, 'base64')); frames.push([f.metadata.timestamp * 1000, name]); cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {}); });
await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: 860, maxHeight: 1864 });
await p.addInitScript(() => addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = 'input[type=tel] { -webkit-text-security: disc; }'; document.head.append(s); })); // the number never shows in the film
p.on('pageerror', e => at(`PAGE ERROR ${e.message}`));
const words = () => p.locator('.talk li').allInnerTexts(), q = p.locator('.ask .q').first(), over = () => p.getByRole('heading', { name: /Done!|Call ended|They need an answer|would not continue/ }).count();
try {
  if ((await fetch(`http://localhost:${port}/api/health`).then(r => r.json())).phone !== true) throw new Error('phone settings are missing');
  await until(async () => (await reach('/api/health')) === 200, 'the public address to reach Rook', 20000); at('reachable from outside');
  await p.goto(`http://localhost:${port}/app/`); await p.getByRole('radio', { name: /An office/ }).click(); await p.getByRole('radio', { name: /Ring their phone/ }).waitFor(); await p.getByLabel('Their phone number').fill(`+${number}`); await p.getByLabel('Passcode').fill('check'); await p.getByLabel('Your name').fill('Maya Lee');
  await p.locator('label.check input').check(); await p.getByRole('button', { name: 'Next' }).click();
  await p.getByLabel('Or type it').fill('Please move my dentist appointment to next week, any afternoon.'); await p.waitForFunction(() => !document.querySelector('.go.big')?.disabled, null, { timeout: 60000 }); at('signing is ready');
  await p.getByRole('button', { name: 'Use this' }).click(); await p.getByRole('button', { name: 'Call now' }).waitFor(); await sleep(2500); if ((await reach('/api/health')) !== 200) throw new Error('the public address dropped, so nothing was rung'); await p.getByRole('button', { name: 'Call now' }).click(); at(real ? 'RINGING NOW, please pick up' : 'calling');
  await until(() => dialled, 'the call to be placed');
  if (!real) standIn().catch(e => at(`stand-in: ${e.message}`));
  await until(async () => heardAny || await over(), 'someone to pick up', 75000); if (await over()) throw new Error(`no conversation: ${await p.locator('.main').innerText()}`); at('picked up');
  // Maya answers whatever comes, in any order. One answer is signed to the camera, the rest are tapped.
  let done = '', signed = false; const deadline = Date.now() + 210000;
  while (!(await over()) && Date.now() < deadline) {
    const text = await q.innerText({ timeout: 300 }).catch(() => ''), id = `${text}|${(await words().catch(() => [])).length}`; if (!text || id === done) { await sleep(150); continue; }
    done = id; at(`question: ${text} (page ${await p.evaluate(() => `${document.documentElement.scrollHeight} of ${innerHeight}, scrolled ${scrollY}`)})`); await sleep(1800);
    if (/tuesday/i.test(text) && !signed) {
      signed = true; await p.getByRole('button', { name: 'Sign it', exact: true }).click(); await p.locator('video.preview').waitFor(); await sleep(6800); await p.getByRole('button', { name: 'Done signing' }).click();
      const no = p.getByRole('button', { name: 'Not that' }); await no.waitFor({ timeout: 15000 }).catch(() => {});
      if (await no.count()) { const read = await q.innerText(); at(`IRIS read from the camera: ${read}`); await sleep(1500); if (/tuesday/i.test(read) && !(await p.locator('.ask .warn').count())) { await p.getByRole('button', { name: 'Say it' }).first().click(); done = ''; continue; } await no.click(); }
      at('signing was not usable, so tapping instead');
    }
    const o = p.locator('.opt').first(); if (await o.count()) { at(`tapped: ${await o.innerText()}`); await o.click({ timeout: 3000 }).catch(() => {}); done = ''; }
  }
  await sleep(2500); await p.screenshot({ path: `${OUT}/end.png` }); console.log((await words()).join(' | ').replace(/\n/g, ': ')); at(await p.getByText('4719', { exact: true }).count() ? 'FINISHED with 4719' : `ENDED: ${await p.locator('.main h1').innerText().catch(() => '?')}`);
  if (await p.getByRole('button', { name: 'Hang up' }).isVisible()) await p.getByRole('button', { name: 'Hang up' }).click(); await sleep(real ? 4000 : 500);
} catch (e) { at(`STUCK ${e.message.split('\n')[0]}`); process.exitCode = 1; await p.getByRole('button', { name: 'Hang up' }).click({ timeout: 1500 }).catch(() => {}); await sleep(1500); }
finally {
  clearInterval(feed); await ctx.close(); await browser.close(); tunnel.kill(); srv.close(); srv.closeAllConnections();
  if (picked) {
    // Two people talking at once would spoil the recording, so it is measured.
    const a = track(them), b = track(rook), loud = (x, i) => { let m = 0; for (let j = i; j < Math.min(i + 1600, x.length - 1); j += 2) m = Math.max(m, Math.abs(x.readInt16LE(j))); return m > 700; }; let both = 0, where = [];
    for (let i = 0; i < Math.min(a.length, b.length); i += 1600) if (loud(a, i) && loud(b, i)) { both += 50; where.push((i / 32000).toFixed(1)); } at(both ? `voices overlap for ${both} ms, from ${where[0]}s to ${where.at(-1)}s after pickup` : 'voices never overlap');
    writeFileSync(`${OUT}/them.wav`, wav(track(them))); writeFileSync(`${OUT}/rook.wav`, wav(track(rook)));
    const last = frames.at(-1), list = frames.map(([t, f], i) => `file '${f}'\nduration ${(((frames[i + 1]?.[0] ?? t + 1500) - t) / 1000).toFixed(4)}`).join('\n'); writeFileSync(`${OUT}/frames/list.txt`, `${list}\nfile '${last[1]}'\n`);
    const late = ((picked - frames[0][0]) / 1000).toFixed(2);
    const r = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-i', `${OUT}/frames/list.txt`, '-itsoffset', late, '-i', `${OUT}/them.wav`, '-itsoffset', late, '-i', `${OUT}/rook.wav`, '-filter_complex', '[1:a][2:a]amix=inputs=2:normalize=0[a]', '-map', '0:v', '-map', '[a]', '-vf', 'fps=30,scale=860:1864:force_original_aspect_ratio=decrease,pad=860:1864', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '18', '-c:a', 'aac', `${OUT}/call-${t0}.mp4`], { encoding: 'utf8' }); at(r.status === 0 ? `recorded ${OUT}/call-${t0}.mp4` : `recording failed: ${r.stderr.slice(-300)}`);
  }
  writeFileSync(`${OUT}/events.json`, JSON.stringify(events, null, 1)); setTimeout(() => process.exit(), 500);
}

/** Plays the phone service and a dentist who answers in recorded lines. */
async function standIn() {
  const line = k => { const b = spawnSync('ffmpeg', ['-loglevel', 'error', '-i', `experiments/out/lines/${k}.mp3`, '-af', 'highpass=f=300,lowpass=f=3400', '-ar', '8000', '-ac', '1', '-c:a', 'pcm_mulaw', '-f', 'wav', 'pipe:1']).stdout; return spawnSync('ffmpeg', ['-loglevel', 'error', '-i', 'pipe:0', '-ar', '16000', '-ac', '1', '-f', 's16le', 'pipe:1'], { input: b }).stdout; };
  await sleep(2500); let queue = [], play = [], next = Date.now(), last = 0, ended = 0; ws = new WebSocket(dialled.ncco[0].endpoint[0].uri, 'WSBRIDGE', { lookup });
  ws.on('message', (d, bin) => { if (bin) play.push(d); else { const m = JSON.parse(d); if (m.action === 'notify') play.push(m); if (m.action === 'clear') { play = []; ws.send('{"event":"websocket:cleared"}'); } } });
  await new Promise((r, j) => { ws.on('open', r); ws.on('error', j); }); ws.send('{"event":"websocket:connected","content-type":"audio/l16;rate=16000"}');
  feed = setInterval(() => { while (Date.now() >= next) { next += 20; const f = Buffer.from(queue.shift() ?? Buffer.alloc(640)); for (let i = 0; i < f.length; i += 2) f.writeInt16LE(Math.max(-32768, Math.min(32767, f.readInt16LE(i) + Math.round((Math.random() - .5) * 120))), i); if (ws.readyState === 1) ws.send(f); while (play.length && !Buffer.isBuffer(play[0]) && (ended = Date.now())) ws.send(JSON.stringify({ event: 'websocket:notify', payload: play.shift().payload })); if (play.shift()) last = Date.now(); } }, 5);
  const quiet = () => until(() => last && !play.length && Date.now() - last > 1200, 'Rook to finish', 60000), talk = async k => { const b = line(k); for (let i = 0; i + 640 <= b.length; i += 640) queue.push(b.subarray(i, i + 640)); await until(() => !queue.length, 'line'); };
  const answered = async re => { await until(async () => (await words()).some(w => /^You/.test(w) && re.test(w)), 'an answer', 60000); const seen = Date.now(); await until(() => ended > seen, 'Rook to say it aloud', 30000); await quiet(); }; // the answer is on screen before it is spoken
  await quiet(); await talk('dob'); await answered(/share/i); await talk('time'); await answered(/tuesday/i); await talk('conf');
}
