// Runs one whole call live: menu, hold, a private question, a time, a confirmation and a call back.
// Nothing is mocked. Maya's answers are generated ASL clips read by IRIS; the clinic's lines are generated speech.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { createServer } from '../server/http.ts';
import { reader, wav } from '../server/reader.ts';
process.loadEnvFile('.env');
const key = process.env.SIGN_SPEAK_API_KEY;
await mkdir('experiments/out', { recursive: true });
const says = { dob: 'Sure. Can I have her date of birth, please?', time: 'No problem. We have Tuesday at 3 PM. Would that work?', conf: 'Great, that is booked. Your confirmation number is 4 7 1 9.', back: 'Hi, Monday at 10 AM just opened up. Would you like it?', conf2: 'All done. Your confirmation number is 5 2 0 6.' };
const audio = {};
await mkdir('experiments/out/lines', { recursive: true });
for (const k in says) { const f = `experiments/out/lines/${k}.mp3`; let b = await readFile(f).catch(() => null); if (!b) { const r = await fetch('https://api.sign-speak.com/v1/audio/speech', { method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ input: says[k], voice: 'default-male' }) }); if (!r.ok) throw new Error(await r.text()); b = Buffer.from(await r.arrayBuffer()); await writeFile(f, b); } audio[k] = b.toString('base64'); }
const read = reader(process.env), heard = []; let nth = 0;
const saving = async pcm => { const n = ++nth; if (process.env.SAVE_AUDIO) await writeFile(`${process.env.SAVE_AUDIO}-${n}.wav`, wav(pcm)); const s = await read(pcm); heard.push(s); return s; };
const srv = createServer({ key, read: read && saving, env: process.env, version: 'check', timing: { holdMs: 6000 } }).listen(0);
const base = `http://localhost:${srv.address().port}`;
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio'] });
try {
  const page = await browser.newPage();
  page.on('console', m => console.error(m.text())); page.on('pageerror', e => console.error('page error', e.message));
  await page.goto(base + '/api/health'); // any page on the same origin will do
  const out = await page.evaluate(async audio => {
    const { CallerSide, ClinicSide } = await import('/rook.js');
    const T = performance.now(), now = () => Math.round(performance.now() - T), sleep = ms => new Promise(r => setTimeout(r, ms)), log = [], times = {};
    const say = (...a) => { log.push([now(), ...a]); console.log((now() / 1000).toFixed(1) + 's', ...a); };
    const clip = async name => { const v = Object.assign(document.createElement('video'), { muted: true, playsInline: true, width: 80, src: URL.createObjectURL(await (await fetch(`/clips/${name}.mp4`)).blob()) }); document.body.append(v); await new Promise(r => { v.oncanplaythrough = r; v.load(); }); return v; };
    const names = ['brief', 'no_share', 'tuesday', 'monday'], vids = Object.fromEntries(await Promise.all(names.map(async n => [n, await clip(n)])));
    const post = async (u, b) => { const r = await fetch(u, { method: 'POST', body: JSON.stringify(b) }); const j = await r.json(); if (!r.ok) throw new Error(j.error); return j; };
    const t0 = performance.now(), b = await post('/api/brief', { request: 'Please move my dentist appointment to next week, any afternoon.', name: 'Maya Lee' }); times.briefMs = Math.round(performance.now() - t0); say('plan', JSON.stringify(b));
    const c = await post('/api/calls', { plan: { name: 'Maya Lee', goal: b.goal }, menu: true });
    const maya = new CallerSide(c.id, c.callerToken), desk = new ClinicSide(c.id, c.clinicToken);
    const until = (side, type, f = () => true, ms = 30000) => new Promise((r, j) => { const h = e => { if (f(e.detail)) { side.removeEventListener(type, h); r(e.detail); } }; side.addEventListener(type, h); setTimeout(() => j(new Error(`waited too long for ${type}`)), ms); });
    maya.on('clinic.speech', m => say('speech', m.on)).on('clinic.partial', m => say('partial', m.text)).on('state', m => say('state', m.state)).on('pressed', m => say('pressed', m.keys)).on('said', m => say(m.who, m.text)).on('question', m => say('QUESTION', m.short, '|', m.options.join(' / '))).on('draft', m => say('DRAFT', m.text, m.warning ? `(WARNING: ${m.warning})` : '')).on('corrected', m => say('CORRECTED', m.from, '->', m.text)).on('unreadable', () => say('UNREADABLE')).on('session.error', m => say('ERROR', m.message)); desk.on('voice', m => say('ROOK SAYS', `[${m.kind}]`, m.text));
    await Promise.all([until(maya, 'snapshot'), until(desk, 'snapshot')]);
    const mic = new AudioContext(); await mic.resume(); const micOut = mic.createMediaStreamDestination(); await desk.listen(micOut.stream);
    const talk = async k => { const bytes = Uint8Array.from(atob(audio[k]), x => x.charCodeAt(0)), buf = await mic.decodeAudioData(bytes.buffer), s = mic.createBufferSource(); s.buffer = buf; s.connect(micOut); s.start(); await sleep(buf.duration * 1000); return performance.now(); };
    const cv = Object.assign(document.createElement('canvas'), { width: 688, height: 512 }), cx = cv.getContext('2d'); let src = vids.brief; setInterval(() => cx.drawImage(src, 0, 0, 688, 512), 33); const track = cv.captureStream(30).getVideoTracks()[0];
    const sign = async k => { const v = vids[k]; src = v; v.currentTime = 0; await sleep(100); await maya.startSigning(track); const d = Promise.race([until(maya, 'draft'), until(maya, 'unreadable')]); await v.play(); await new Promise(r => { v.onended = r; }); const end = performance.now(); await maya.stopSigning(); const m = await d; (times.signEndToDraftMs ??= []).push(Math.round(performance.now() - end)); return m; };
    const speakOf = async m => { const s = performance.now(); await (await fetch(m.audio)).arrayBuffer(); return Math.round(performance.now() - s); };
    // Like a careful caller: use the signed answer only if it says what she meant.
    const pick = (d, q, meant) => d.id && !d.warning && meant.test(d.text) ? d : { option: q.options[0], q: q.id };
    const approve = async d => { const v = until(desk, 'voice', m => m.kind === 'approved'); const s = performance.now(); d.id ? maya.confirm(d.id) : maya.choose(d.option, d.q); const m = await v; await speakOf(m); (times.approveToVoiceMs ??= []).push(Math.round(performance.now() - s)); };
    const askAfter = async k => { const q = until(maya, 'question'), first = until(desk, 'voice', () => true).catch(() => null); const end = await talk(k); const m = await q; (times.speechEndToQuestionMs ??= []).push(Math.round(performance.now() - end)); const v = await first; if (v) { await speakOf(v); (times.speechEndToVoiceMs ??= []).push(Math.round(performance.now() - end)); } return m; };
    const s0 = performance.now(); await maya.openSession({ avatar: true }); times.sessionMs = Math.round(performance.now() - s0); say('session ready');
    const ring = until(desk, 'state', m => m.state === 'ringing', 70000); maya.start(); await ring;
    const open = until(desk, 'voice'); const p0 = performance.now(); desk.answer(); await speakOf(await open); times.pickupToVoiceMs = Math.round(performance.now() - p0);
    let q = await askAfter('dob'); let d = await sign('no_share'); await approve(pick(d, q, /(not|n't).*want.*shar/i));
    q = await askAfter('time'); d = await sign('tuesday'); await approve(pick(d, q, /yes.*tuesday/i));
    const fin = until(desk, 'state', m => m.state === 'done'); await talk('conf'); const r1 = (await fin).result; say('RESULT', JSON.stringify(r1));
    await sleep(500); const inc = until(maya, 'state', m => m.state === 'incoming'); desk.callBack(); await inc; const v2 = until(desk, 'voice'); maya.accept(); await v2;
    const q2 = until(maya, 'question', m => m.options.length > 0 && /monday/i.test(m.short)); const e2 = await talk('back'); const m2 = await q2; times.callbackSpeechEndToQuestionMs = Math.round(performance.now() - e2); d = await sign('monday'); await approve(pick(d, m2, /monday/i));
    const fin2 = until(desk, 'state', m => m.state === 'done'); await talk('conf2'); const r2 = (await fin2).result; say('RESULT', JSON.stringify(r2));
    const record = await (await fetch(`/api/calls/${c.id}/record`, { headers: { Authorization: `Bearer ${c.callerToken}` } })).json();
    await maya.closeSession(); maya.end(); desk.end(); return { times, r1, r2, record };
  }, audio);
  await writeFile('experiments/out/call.json', JSON.stringify(out, null, 2)); console.log(JSON.stringify({ times: out.times, first: out.r1, second: out.r2 }, null, 1));
} finally { await browser.close(); srv.close(); srv.closeAllConnections(); }
