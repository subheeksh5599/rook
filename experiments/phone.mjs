// A whole phone call with everything live except the phone network itself.
// This file stands in for the phone service: it opens the same sound connection, over the internet, at phone quality and real speed.
// Usage: node experiments/phone.mjs <camera.mjpeg>   (needs cloudflared, ffmpeg and the clinic lines in experiments/out/lines)
import { spawn, spawnSync } from 'node:child_process';
import { generateKeyPairSync } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { Resolver } from 'node:dns/promises';
import { chromium } from 'playwright-core';
import { WebSocket } from 'ws';
import { createServer } from '../server/http.ts';
import { wav } from '../server/reader.ts';
import { writeFile } from 'node:fs/promises';
process.loadEnvFile('.env'); const cam = process.argv[2], OUT = 'experiments/out/phone'; await mkdir(OUT, { recursive: true });
const t0 = Date.now(), at = s => console.log(`${((Date.now() - t0) / 1000).toFixed(1)}s`, s), sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (f, what, ms = 40000) => { const e = Date.now() + ms; while (Date.now() < e) { const v = await f(); if (v) return v; await sleep(50); } throw new Error(`waited too long for ${what}`); };
const port = 8790, tunnel = spawn('cloudflared', ['tunnel', '--no-autoupdate', '--url', `http://localhost:${port}`]); let log = ''; tunnel.stderr.on('data', d => { log += d; });
const url = (await until(() => log.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/), 'a public address'))[0]; await until(() => /Registered tunnel connection/.test(log), 'the tunnel'); const dns = new Resolver(); dns.setServers(['1.1.1.1']); const host = new URL(url).hostname, ip = (await until(() => dns.resolve4(host).catch(() => null), 'the address to exist', 60000))[0]; at(`public address ready`); // asked directly, because some networks remember a failed lookup
const lookup = (_h, o, cb) => (o?.all ? cb(null, [{ address: ip, family: 4 }]) : cb(null, ip, 4));
let dialled = null; const phoneFetch = async (u, o) => { if (o.method === 'POST') dialled = JSON.parse(o.body); return new Response('{"uuid":"leg-1"}', { status: 201 }); };
const key = generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } }).privateKey;
const srv = createServer({ key: process.env.SIGN_SPEAK_API_KEY, version: 'phone', phoneFetch, env: { ...process.env, VONAGE_APPLICATION_ID: 'check', VONAGE_PRIVATE_KEY: key, PUBLIC_URL: url, PHONE_CODE: 'check', PHONE_ALLOWED: '15550100' } }).listen(port);
const line = k => { const b = spawnSync('ffmpeg', ['-loglevel', 'error', '-i', `experiments/out/lines/${k}.mp3`, '-af', 'highpass=f=300,lowpass=f=3400', '-ar', '8000', '-ac', '1', '-c:a', 'pcm_mulaw', '-f', 'wav', 'pipe:1']).stdout; return spawnSync('ffmpeg', ['-loglevel', 'error', '-i', 'pipe:0', '-ar', '16000', '-ac', '1', '-f', 's16le', 'pipe:1'], { input: b }).stdout; };
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${cam}`] });
let feed; const heard = [];
try {
  const p = await browser.newPage({ viewport: { width: 390, height: 844 } }); p.on('pageerror', e => at(`PAGE ERROR ${e.message}`));
  await p.goto(`http://localhost:${port}/app/`);
  await p.getByRole('radio', { name: /An office/ }).click(); await p.getByRole('radio', { name: /Ring their phone/ }).waitFor(); await p.getByLabel('Their phone number').fill('+1 555 0100'); await p.getByLabel('Passcode').fill('check'); await p.getByLabel('Your name').fill('Maya Lee'); await p.screenshot({ path: `${OUT}/1.png`, fullPage: true }); await p.getByRole('button', { name: 'Next' }).click();
  await p.getByLabel('Or type it').fill('Please move my dentist appointment to next week, any afternoon.'); await p.waitForFunction(() => !document.querySelector('.go.big')?.disabled, null, { timeout: 60000 }); await p.getByRole('button', { name: 'Use this' }).click(); await p.getByRole('button', { name: 'Call now' }).click(); at('calling');
  await until(() => dialled, 'the call to be placed'); at(`placed a call to ${dialled.to[0].number}`); await sleep(1500);
  const ws = new WebSocket(dialled.ncco[0].endpoint[0].uri, 'WSBRIDGE', { lookup }); let queue = [], play = [], first = 0, spoke = 0, marks = [];
  ws.on('message', (d, bin) => { if (bin) { if (!first) first = Date.now(); if (!play.length) spoke = Date.now(); play.push(d); } else { const m = JSON.parse(d); if (m.action === 'notify') play.push(m); if (m.action === 'clear') play = []; } }); let closed = false; ws.on('close', () => { closed = true; });
  await new Promise((r, j) => { ws.on('open', r); ws.on('error', j); }); const picked = Date.now(); ws.send('{"event":"websocket:connected","content-type":"audio/l16;rate=16000"}'); at('picked up');
  // Both directions run at real speed, one 20 ms frame at a time, over faint line noise.
  let next = Date.now(); feed = setInterval(() => { while (Date.now() >= next) { next += 20; const f = Buffer.from(queue.shift() ?? Buffer.alloc(640)); for (let i = 0; i < f.length; i += 2) f.writeInt16LE(Math.max(-32768, Math.min(32767, f.readInt16LE(i) + Math.round((Math.random() - .5) * 120))), i); if (ws.readyState === 1) ws.send(f); while (play.length && !Buffer.isBuffer(play[0])) ws.send(JSON.stringify({ event: 'websocket:notify', payload: play.shift().payload })); const o = play.shift(); if (o) heard.push(o); } }, 5);
  const silent = () => until(() => !play.length, 'Rook to finish talking', 60000), talk = async k => { const b = line(k); for (let i = 0; i + 640 <= b.length; i += 640) queue.push(b.subarray(i, i + 640)); await until(() => !queue.length, 'line'); return Date.now(); };
  const words = () => p.locator('.talk li').allInnerTexts(), q = p.locator('.q').first();
  await until(() => first, 'the opening words'); at(`first words ${first - picked} ms after pickup`); await silent(); at('opening finished');
  let end = await talk('dob'); await q.filter({ hasText: /date of birth/i }).waitFor({ timeout: 20000 }); at(`question on screen ${Date.now() - end} ms after they stopped`); await p.screenshot({ path: `${OUT}/2.png`, fullPage: true }); await p.locator('.opt').first().click(); await sleep(300); await silent();
  end = await talk('time'); await q.filter({ hasText: /tuesday 3 pm/i }).waitFor({ timeout: 20000 }); at(`question on screen ${Date.now() - end} ms after they stopped`);
  await p.getByRole('button', { name: 'Sign it' }).click(); await p.locator('video.preview').waitFor(); await sleep(6800); await p.screenshot({ path: `${OUT}/3.png`, fullPage: true }); await p.getByRole('button', { name: 'Done signing' }).click(); const no = p.getByRole('button', { name: 'Not that' }); await Promise.race([no.waitFor({ timeout: 20000 }), p.locator('.err').waitFor({ timeout: 20000 })]).catch(() => {});
  if (await no.count()) { at(`IRIS read from the camera: ${await q.innerText()}${await p.locator('.warn').count() ? ' (warned)' : ''}`); if (/tuesday/i.test(await q.innerText())) await p.getByRole('button', { name: 'Say it' }).first().click(); else { await no.click(); await p.locator('.opt').filter({ hasText: /^Yes/ }).click(); } } else { at('signing was not readable, tapped instead'); await p.locator('.opt').filter({ hasText: /^Yes/ }).click(); }
  await sleep(1500); await silent(); await talk('conf'); await p.getByText('4719', { exact: true }).waitFor({ timeout: 20000 }); at('confirmation 4719'); await until(() => closed, 'Rook to hang up', 20000); at('Rook said goodbye and hung up'); await p.screenshot({ path: `${OUT}/4.png`, fullPage: true }); console.log((await words()).join(' | ').replace(/\n/g, ': ')); at('FINISHED');
} catch (e) { at(`STUCK ${e.message.split('\n')[0]}`); process.exitCode = 1; } finally { clearInterval(feed); await writeFile(`${OUT}/what-the-phone-heard.wav`, wav(Buffer.concat(heard))); await browser.close(); tunnel.kill(); srv.close(); srv.closeAllConnections(); setTimeout(() => process.exit(), 500); }
