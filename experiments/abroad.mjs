// A whole call in two browsers. Maya signs in ASL to a camera. The dentist speaks Spanish or French out loud and hears it back.
// Live: IRIS, translation, the browser's speech recognition and its voice. Not live: Maya is an avatar video, and the dentist's words are Mac text to speech.
// Usage: node experiments/abroad.mjs <camera.mjpeg> [es|fr] [screenshots folder]   (Mac only, needs Chrome and ffmpeg)
import { execFileSync } from 'node:child_process';
import { mkdir, readFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { createServer } from '../server/http.ts';
process.loadEnvFile('.env'); const [cam, lang = 'es', out = `experiments/out/${lang}-call`] = process.argv.slice(2); await mkdir(out, { recursive: true });
const T = {
  es: { voice: 'Paulina', answer: 'Contestar', dob: 'Claro. ¿Me puede dar la fecha de nacimiento de la paciente, por favor?', time: 'No pasa nada. Tenemos el martes a las tres de la tarde. ¿Le viene bien?', conf: 'Perfecto, queda reservado. Su número de confirmación es cuatro siete uno nueve.' },
  fr: { voice: 'Thomas', answer: 'Répondre', dob: 'Bien sûr. Pouvez-vous me donner la date de naissance de la patiente ?', time: 'Pas de problème. Nous avons mardi à quinze heures. Est-ce que ça vous convient ?', conf: 'Parfait, c’est réservé. Votre numéro de confirmation est le quatre, sept, un, neuf.' },
}[lang], LINES = { dob: T.dob, time: T.time, conf: T.conf }, sound = {};
for (const [k, t] of Object.entries(LINES)) { execFileSync('say', ['-v', T.voice, '-o', `${out}/${k}.aiff`, t]); execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', `${out}/${k}.aiff`, '-ar', '48000', '-ac', '1', `${out}/${k}.wav`]); sound[k] = (await readFile(`${out}/${k}.wav`)).toString('base64'); }
const srv = createServer({ key: process.env.SIGN_SPEAK_API_KEY, env: process.env, version: 'spanish' }).listen(0), base = `http://localhost:${srv.address().port}`;
const t0 = Date.now(), at = s => console.log(`${((Date.now() - t0) / 1000).toFixed(1)}s`, s), sleep = ms => new Promise(r => setTimeout(r, ms));
const open = args => chromium.launch({ channel: 'chrome', headless: true, args: ['--autoplay-policy=no-user-gesture-required', '--use-fake-ui-for-media-stream', '--mute-audio', ...args] });
const b1 = await open(['--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${cam}`]), b2 = await open([]);
let m, d;
try {
  m = await b1.newPage({ viewport: { width: 390, height: 844 } }); d = await b2.newPage({ viewport: { width: 390, height: 844 } }); for (const [n, p] of [['maya', m], ['dentist', d]]) { p.on('pageerror', e => at(`${n} PAGE ERROR ${e.message}`)); }
  await d.addInitScript(() => {
    const ac = new AudioContext(), to = ac.createMediaStreamDestination(); navigator.mediaDevices.getUserMedia = async () => to.stream; window.said = [];
    window.sayAloud = async b64 => { const buf = await ac.decodeAudioData(Uint8Array.from(atob(b64), c => c.charCodeAt(0)).buffer), s = ac.createBufferSource(); s.buffer = buf; s.connect(to); await ac.resume(); s.start(); await new Promise(r => { s.onended = r; }); };
    const speak = speechSynthesis.speak.bind(speechSynthesis); speechSynthesis.speak = u => { if (u.text) { const x = { text: u.text, voice: u.voice?.name, start: 0, ms: 0 }; said.push(x); u.addEventListener('start', () => { x.start = Date.now(); }); u.addEventListener('end', () => { x.ms = Date.now() - x.start; }); } speak(u); };
  });
  await m.goto(`${base}/app/`); await m.getByRole('radio', { name: /An office/ }).click(); await m.getByLabel('They speak').selectOption(lang); await m.getByLabel('Your name').fill('Maya Lee'); await m.screenshot({ path: `${out}/1-start.png`, fullPage: true }); await m.getByRole('button', { name: 'Next' }).click();
  const link = await m.getByLabel('Link for the other person').inputValue(); await d.goto(link);
  await m.getByLabel('Or type it').fill('Please move my dentist appointment to next week, any afternoon.'); await m.waitForFunction(() => !document.querySelector('.go.big')?.disabled, null, { timeout: 60000 }); await m.getByRole('button', { name: 'Use this' }).click();
  await m.locator('p.theirs').waitFor({ timeout: 20000 }); at(`${lang} opening: ${await m.locator('p.theirs').innerText()}`); await m.screenshot({ path: `${out}/2-plan.png`, fullPage: true }); await m.getByRole('button', { name: 'Call now' }).click();
  await d.getByRole('button', { name: T.answer }).waitFor(); await d.screenshot({ path: `${out}/3-ringing.png`, fullPage: true }); await d.getByRole('button', { name: T.answer }).click(); at('picked up');
  const quiet = async n => { await d.waitForFunction(n => said.length >= n && said.every(s => s.ms), n, { timeout: 60000 }); await sleep(900); const s = await d.evaluate(() => said.at(-1)); at(`Rook said aloud (${s.voice}, ${s.ms} ms): ${s.text}`); return d.evaluate(() => said.length); };
  let n = await quiet(1); const q = m.locator('.q').first();
  const talk = async (k, re) => { await d.evaluate(b => sayAloud(b), sound[k]); const end = Date.now(); if (re) { await q.filter({ hasText: re }).waitFor({ timeout: 25000 }); at(`on Maya's screen ${Date.now() - end} ms after they stopped: ${await q.innerText()}`); } at(`heard as: ${await d.locator('.talk li.clinic').last().innerText().then(t => t.replace(/\n/g, ': '), () => '(not shown)')}`); };
  await talk('dob', /date of birth/i); await m.screenshot({ path: `${out}/4-question.png`, fullPage: true }); await sleep(2600); await m.locator('.opt').first().click(); n = await quiet(n + 2);
  await talk('time', /tuesday/i); await m.getByRole('button', { name: 'Sign it' }).click(); await m.locator('video.preview').waitFor(); await sleep(6800); await m.getByRole('button', { name: 'Done signing' }).click();
  await m.locator('.ask p.theirs').waitFor({ timeout: 25000 }); at(`IRIS read: ${(await m.locator('.ask').innerText()).replace(/\n/g, ' | ')}`); await m.screenshot({ path: `${out}/5-check.png`, fullPage: true }); await m.getByRole('button', { name: 'Say it' }).first().click();
  await quiet(n + 2); await d.screenshot({ path: `${out}/6-dentist.png`, fullPage: true }); await talk('conf'); await m.getByText('4719', { exact: true }).waitFor({ timeout: 20000 }); at('confirmation 4719'); await m.screenshot({ path: `${out}/7-done.png`, fullPage: true });
  for (const p of [m, d]) at(`sideways overflow ${await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)}`); at('FINISHED');
} catch (e) { at(`STUCK ${e.message.split('\n')[0]}`); await m?.screenshot({ path: `${out}/stuck-maya.png`, fullPage: true }); await d?.screenshot({ path: `${out}/stuck-dentist.png`, fullPage: true }); process.exitCode = 1; }
finally { await m?.goto('about:blank').catch(() => {}); await b1.close(); await b2.close(); srv.close(); srv.closeAllConnections(); }
