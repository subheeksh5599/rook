// Checks the switch between text and sign language during a live call, and that the avatar really moves.
// Usage: node experiments/avatar.mjs [dentist|dentista|mum] [width] [base url]
import { quietMic } from './quiet.mjs';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { createServer } from '../server/http.ts';
try { process.loadEnvFile('.env'); } catch {}
const [kind = 'dentist', width = '1280', given] = process.argv.slice(2), out = 'experiments/out/avatar'; await mkdir(out, { recursive: true });
const srv = given ? null : createServer({ key: process.env.SIGN_SPEAK_API_KEY, env: process.env, version: 'check' }).listen(0), base = given ?? `http://localhost:${srv.address().port}`;
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio', ...quietMic] }), p = await b.newPage({ viewport: { width: Number(width), height: 800 } });
p.on('pageerror', e => console.log('PAGE ERROR', e.message)); const me = p.locator('.caller'), them = p.locator('.other'), narrow = Number(width) < 900;
const side = async n => { if (narrow) await p.locator('.tabs button').nth(n).click(); };
try {
  const t0 = Date.now(); await p.goto(`${base}/try/`); await p.locator(`[data-kind=${kind}]`).click(); await me.getByRole('button', { name: 'Call now' }).click({ timeout: 60000 }); console.log('ready to call', Date.now() - t0, 'ms');
  await side(1); await them.getByRole('button', { name: 'Answer' }).click({ timeout: 60000 }); await p.waitForTimeout(1500); await them.getByText(/Just talk|Hable normalmente/).waitFor({ timeout: 60000 }); await p.waitForTimeout(700);
  await them.locator('button', { hasText: { dentist: 'Sure. Can I have', dentista: 'Claro.', mum: 'Hi love' }[kind] }).first().click(); await side(0); await me.locator('.q').first().waitFor({ timeout: 30000 }); await p.screenshot({ path: `${out}/${kind}-${width}-text.png` });
  await me.getByRole('radio', { name: 'Sign language' }).click(); const t1 = Date.now();
  const look = () => p.evaluate(() => { const v = document.querySelector('.caller video.avatar'); if (!v?.videoWidth) return null; const c = document.createElement('canvas'); c.width = 64; c.height = 48; const x = c.getContext('2d'); x.drawImage(v, 0, 0, 64, 48); return [...x.getImageData(0, 0, 64, 48).data]; });
  let last = null, moved = 0, first = 0; for (let i = 0; i < 40; i++) { const n = await look(); if (n && last) { const d = n.reduce((a, v, k) => a + Math.abs(v - last[k]), 0) / n.length; if (d > .6) { moved++; first ||= Date.now() - t1; } } last = n; if (i === 14 || i === 26) await p.screenshot({ path: `${out}/${kind}-${width}-sign${i}.png` }); await p.waitForTimeout(200); }
  console.log('avatar moving in', moved, 'of 39 checks, first after', first, 'ms; sideways overflow', await p.evaluate(() => document.documentElement.scrollWidth - innerWidth));
  await me.getByRole('radio', { name: 'Text', exact: true }).click(); console.log('back to text, avatar gone:', await me.locator('video.avatar').count() === 0); if (!moved) process.exitCode = 1;
} catch (e) { console.log('STUCK', e.message.split('\n')[0]); await p.screenshot({ path: `${out}/stuck.png` }); process.exitCode = 1; }
finally { await p.goto('about:blank').catch(() => {}); await b.close(); srv?.close(); srv?.closeAllConnections(); }
