// Films a real call on the try page: every screen change as a frame, every voice line as a file, and when each thing happened.
// Usage: node experiments/film/capture.mjs <dentist|dentista|site> [base url]
import { quietMic } from '../quiet.mjs';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { createServer } from '../../server/http.ts';
process.loadEnvFile('.env');
const [kind, given] = process.argv.slice(2), out = `experiments/out/film/${kind}`; await mkdir(`${out}/f`, { recursive: true });
const srv = given ? null : createServer({ key: process.env.SIGN_SPEAK_API_KEY, env: process.env, version: 'film' }).listen(0), base = given ?? `http://localhost:${srv.address().port}`;
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--force-device-scale-factor=2', '--autoplay-policy=no-user-gesture-required', '--mute-audio', ...quietMic] });
const p = await b.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 }), t0 = Date.now(), T = () => (Date.now() - t0) / 1000, frames = [], marks = [], jobs = [], mark = (name, more = {}) => { marks.push({ t: T(), name, ...more }); console.log(T().toFixed(1), name, more.text ?? ''); };
p.on('pageerror', e => mark('PAGE ERROR', { text: e.message }));
const cdp = await p.context().newCDPSession(p); let n = 0;
cdp.on('Page.screencastFrame', f => { const name = `${String(n++).padStart(5, '0')}.jpg`; frames.push([f.metadata.timestamp - t0 / 1000, name]); jobs.push(writeFile(`${out}/f/${name}`, Buffer.from(f.data, 'base64'))); cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {}); });
await p.route('**/api/audio/**', async r => { const a = await r.fetch(), body = await a.body(), id = r.request().url().split('/').at(-1).slice(0, 12); if (body.length > 500) jobs.push(writeFile(`${out}/${id}.mp3`, body)); await r.fulfill({ response: a, body }); });
await p.exposeFunction('note', (name, text) => mark(name, { text }));
await p.addInitScript(() => { const play = Audio.prototype.play; HTMLMediaElement.prototype.play = function () { if (this instanceof HTMLAudioElement && this.src.includes('/api/audio/') && !this.noted?.includes(this.src)) { (this.noted ??= []).push(this.src); note('voice', this.src.split('/').at(-1).slice(0, 12)); } return play.call(this); }; const s = speechSynthesis.speak.bind(speechSynthesis); speechSynthesis.speak = u => { if (u.text) { u.addEventListener('start', () => note('speak', u.text)); u.addEventListener('end', () => note('spoken', u.text)); } s(u); }; });
const sleep = ms => p.waitForTimeout(ms), me = p.locator('.caller'), them = p.locator('.other');
const click = async (l, name) => { await l.waitFor({ timeout: 60000 }); const x = await l.boundingBox(); mark(`click ${name}`, { box: x }); await l.click(); };
const line = (side, t) => side.locator('button', { hasText: t }).first(), quiet = async () => { await them.getByText(/Just talk|Hable normalmente/).waitFor({ timeout: 60000 }); await sleep(700); };
const asked = async re => { await me.locator('.q').filter({ hasText: re }).waitFor({ timeout: 30000 }); mark('question', { text: await me.locator('.q').first().innerText() }); await sleep(2200); };
const signs = async (clip, meant) => { for (let i = 0; i < 5; i++) { await click(line(me, clip), 'sign'); await me.getByRole('button', { name: 'Not that' }).waitFor({ timeout: 30000 }); const text = await me.locator('.q').first().innerText(); mark('read', { text }); await sleep(2600); if (meant.test(text) && !await me.locator('.ask .warn').count()) return click(me.getByRole('button', { name: 'Say it', exact: true }).first(), 'say'); await click(me.getByRole('button', { name: 'Not that' }), 'not that'); } throw new Error('not read'); };
try {
  if (kind === 'site') {
    await p.setViewportSize({ width: 1440, height: 810 }); await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: 2880, maxHeight: 1620 }); await p.goto('https://rook-asl.vercel.app', { waitUntil: 'networkidle' }); mark('site'); await sleep(9000); const h = await p.evaluate(() => document.documentElement.scrollHeight);
    mark('scroll'); await p.evaluate(h => new Promise(r => { const t = performance.now(), end = Math.min(h - innerHeight, 5200); const f = n => { const k = Math.min(1, (n - t) / 9000); scrollTo(0, end * (k < .5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2)); k < 1 ? requestAnimationFrame(f) : r(); }; requestAnimationFrame(f); }), h); await sleep(1000);
  } else {
    await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: 2560, maxHeight: 1600 }); await p.goto(`${base}/try/`); await sleep(1500); await click(p.locator(`[data-kind=${kind}]`), 'start');
    await me.locator('canvas.preview').waitFor({ timeout: 60000 }); mark('request'); await me.getByRole('button', { name: 'Call now' }).waitFor({ timeout: 60000 }); if (kind === 'dentista') await me.locator('p.theirs').first().waitFor({ timeout: 20000 }); mark('plan', { text: await me.locator('[data-opening]').innerText() }); await sleep(3000); await me.getByRole('button', { name: 'Call now' }).scrollIntoViewIfNeeded(); await sleep(700); await click(me.getByRole('button', { name: 'Call now' }), 'call'); await p.evaluate(() => scrollTo(0, 0));
    if (kind === 'dentist') { await me.getByText('Rook is waiting on hold').waitFor({ timeout: 60000 }); mark('hold'); }
    await click(them.getByRole('button', { name: 'Answer' }), 'answer'); mark('answered'); await sleep(1500); await quiet(); mark('opening done');
    const L = kind === 'dentist' ? ['Sure. Can I have', 'We have Tuesday', 'Great, that is booked', 'Hi, Monday at 10', 'All done.'] : ['Claro.', 'Tenemos el martes', 'Perfecto', 'Hola, se quedó', 'Listo.'];
    await click(line(them, L[0]), 'ask dob'); await asked(/date of birth/i); if (kind === 'dentist') { await click(me.getByRole('radio', { name: 'Sign language' }), 'sign language'); await sleep(6500); await click(me.getByRole('radio', { name: 'Text', exact: true }), 'text'); await sleep(900); } await signs('No, I will not share that.', /(not|n't|n’t).*share/i); await sleep(1500); await quiet(); mark('refusal said');
    await click(line(them, L[1]), 'offer'); await asked(/tuesday/i); await signs('Yes, I can come on Tuesday afternoon.', /^(?!.*(not|n't)).*tuesday/i); await sleep(1500); await quiet(); mark('yes said');
    await click(line(them, L[2]), 'confirm'); await me.getByText('4719', { exact: true }).waitFor({ timeout: 20000 }); mark('booked'); await sleep(4000);
    await click(them.getByRole('button', { name: 'Call them back' }), 'call back'); await me.getByRole('button', { name: 'Answer' }).waitFor(); mark('incoming'); await sleep(2000); await click(me.getByRole('button', { name: 'Answer' }), 'maya answers'); await sleep(1200); await quiet();
    await click(line(them, L[3]), 'monday'); await asked(/monday/i); await signs('Yes, I can come on Monday morning.', /^(?!.*(not|n't)).*monday/i); await sleep(1500); await quiet(); await click(line(them, L[4]), 'confirm 2'); await me.getByText('5206', { exact: true }).waitFor({ timeout: 20000 }); mark('moved'); await sleep(3000);
  }
  mark('END');
} catch (e) { mark('STUCK', { text: e.message.split('\n')[0] }); process.exitCode = 1; await p.screenshot({ path: `${out}/stuck.png` }); }
finally { await cdp.send('Page.stopScreencast').catch(() => {}); await Promise.all(jobs); await writeFile(`${out}/log.json`, JSON.stringify({ frames, marks })); await p.goto('about:blank').catch(() => {}); await b.close(); srv?.close(); srv?.closeAllConnections(); }
