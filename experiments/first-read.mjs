// How well IRIS reads the first thing signed in a call: opens the try page again and again, and prints what Rook understood.
// Usage: node experiments/first-read.mjs [times]
import { quietMic } from './quiet.mjs';
import { chromium } from 'playwright-core';
import { createServer } from '../server/http.ts';
try { process.loadEnvFile('.env'); } catch {}
const times = Number(process.argv[2] ?? 6), srv = createServer({ key: process.env.SIGN_SPEAK_API_KEY, env: { ...process.env, LLM_API_KEY: '' }, version: 'check' }).listen(0), base = `http://localhost:${srv.address().port}`;
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio', ...quietMic] });
try { for (let i = 0; i < times; i++) { const p = await b.newPage(); await p.goto(`${base}/try/`); await p.locator('[data-kind=dentist]').click(); const l = p.locator('.caller .fine', { hasText: 'Rook understood' }); console.log(await l.waitFor({ timeout: 45000 }).then(() => l.innerText(), () => 'nothing read')); await p.goto('about:blank'); await p.close(); } }
finally { await b.close(); srv.close(); srv.closeAllConnections(); }
