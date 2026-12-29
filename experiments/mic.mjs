// Checks that no sound is lost between a microphone and the server. Chrome's microphone is fed from a recording.
// Usage: node experiments/mic.mjs <48 kHz wav with one sentence every 5 s> [mic|context|same|bridge]
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { createServer } from '../server/http.ts';
const [file, how = 'mic'] = process.argv.slice(2), got = [];
const srv = createServer({ key: 'none', env: {}, version: 'mic', voice: { prepare: () => '0'.repeat(40), get: () => Promise.resolve(Buffer.alloc(0)) }, ask: null, read: async pcm => { let a = -1, b = 0; for (let i = 0; i < pcm.length / 2; i++) if (Math.abs(pcm.readInt16LE(i * 2)) > 400) { if (a < 0) a = i; b = i; } got.push(((b - a) / 16000).toFixed(2)); return 'ok'; } , timing: { joinMs: 1 } }).listen(0);
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--autoplay-policy=no-user-gesture-required', ...(process.env.REAL_CLOCK ? [] : ['--mute-audio']), '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${file}`] });
try {
  const page = await browser.newPage(); await page.goto(`http://localhost:${srv.address().port}/api/health`);
  await page.evaluate(async ([how, b64]) => {
    const { CallerSide, ClinicSide } = await import('/rook.js'), sleep = ms => new Promise(r => setTimeout(r, ms));
    const c = await (await fetch('/api/calls', { method: 'POST', body: JSON.stringify({ plan: { name: 'A', goal: 'Test.' }, menu: false }) })).json();
    const caller = new CallerSide(c.id, c.callerToken), desk = new ClinicSide(c.id, c.clinicToken); desk.viaContext = how !== 'mic'; await sleep(500); caller.start(); await sleep(100); desk.answer();
    if (how === 'mic' || how === 'context') { await desk.listen(await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } })); await sleep(70000); return; }
    const mic = new AudioContext(), out = mic.createMediaStreamDestination(); await desk.listen(out.stream);
    const ac = how === 'same' ? desk.ac : mic, buf = await ac.decodeAudioData(Uint8Array.from(atob(b64), x => x.charCodeAt(0)).buffer), s = ac.createBufferSource(); s.buffer = buf; s.connect(how === 'same' ? desk.node : out); s.start(); await sleep(50000);
  }, [how, (await readFile(file)).toString('base64')]);
  console.log(how, 'seconds of speech per sentence:', got.join(' '));
} finally { await browser.close(); srv.close(); srv.closeAllConnections(); }
