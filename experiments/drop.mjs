// Finds out why a signing connection drops in the middle of a call. Prints every connection change and server event.
// It can also end the Sign-Speak session on purpose, to check that Rook reconnects.
// Usage: node experiments/drop.mjs <seconds to wait before the reply> [upload limit in kbit/s] [base url]
//        CUT=before or CUT=during ends the session before the reply, or halfway through signing it.
import { quietMic } from './quiet.mjs';
import { chromium } from 'playwright-core';
import { createServer } from '../server/http.ts';
try { process.loadEnvFile('.env'); } catch {}
const [wait = '5', kbps = '0', given] = process.argv.slice(2);
const srv = given ? null : createServer({ key: process.env.SIGN_SPEAK_API_KEY, env: { ...process.env, STT_MODEL: '' }, version: 'drop' }).listen(0), base = given ?? `http://localhost:${srv.address().port}`;
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio', ...quietMic] }), p = await b.newPage({ viewport: { width: 1280, height: 860 } });
const t0 = Date.now(), at = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(1) + 's', ...a); p.on('pageerror', e => at('PAGE ERROR', e.message)); await p.exposeFunction('tellTest', (...a) => at(...a));
await p.addInitScript(() => { const get = window.fetch; window.fetch = async (u, o = {}) => { const r = await get(u, o); if (/realtime\/calls/.test(String(u)) && o.method === 'POST') window.cut = () => get(new URL(r.headers.get('Location'), u), { method: 'DELETE', headers: { Authorization: o.headers.Authorization } }); return r; }; });
await p.addInitScript(() => { const R = RTCPeerConnection; window.RTCPeerConnection = class extends R {
  constructor(...a) { super(...a); window.pcs = this; this.addEventListener('connectionstatechange', () => tellTest('CONNECTION', this.connectionState)); this.addEventListener('iceconnectionstatechange', () => tellTest('ice', this.iceConnectionState)); }
  createDataChannel(...a) { const d = super.createDataChannel(...a); d.addEventListener('message', e => { const m = JSON.parse(e.data); if (!/delta|usage/.test(m.type)) tellTest('event', JSON.stringify(m).slice(0, 260)); }); d.addEventListener('close', () => tellTest('data channel closed')); return d; } }; });
const me = p.locator('.caller'), them = p.locator('.other');
const net = async on => { const c = await p.context().newCDPSession(p); await c.send('Network.enable'); await c.send('Network.emulateNetworkConditions', { offline: false, latency: 120, downloadThroughput: 4e6 / 8, uploadThroughput: Number(kbps) * 1000 / 8, packetLoss: on ? 3 : 0, packetQueueLength: 50 }); at('network limited to', kbps, 'kbit/s'); };
try {
  await p.goto(`${base}/try/`); await p.locator('[data-kind=mum]').click(); await me.getByRole('button', { name: 'Call now' }).click({ timeout: 90000 }); await them.getByRole('button', { name: 'Answer' }).click({ timeout: 60000 }); at('answered; waiting', wait, 's'); if (Number(kbps)) await net(true); await p.waitForTimeout(Number(wait) * 1000);
  await them.locator('button', { hasText: 'Hi love' }).first().click(); await me.locator('.q').first().waitFor({ timeout: 30000 }); at('question shown'); await p.waitForTimeout(1500);
  const cut = async () => { at('CUTTING the session'); await p.evaluate(() => window.cut()); };
  if (process.env.CUT === 'before') { await cut(); await p.waitForTimeout(1200); at('screen says:', await me.locator('.wait, .err').allInnerTexts()); }
  await me.locator('button', { hasText: 'I am happy to talk with you.' }).first().click({ timeout: 30000 }); if (process.env.CUT === 'during') { await p.waitForTimeout(1100); await cut(); } await Promise.race([me.getByRole('button', { name: 'Not that' }).waitFor({ timeout: 40000 }), me.locator('.err').waitFor({ timeout: 40000 })]);
  at('RESULT', await me.locator('.err').count() ? `ERROR ${await me.locator('.err').innerText()}` : `read: ${await me.locator('.q').first().innerText()}`);
} catch (e) { at('STUCK', e.message.split('\n')[0], '|', (await me.innerText().catch(() => '')).replace(/\n/g, ' / ').slice(0, 300)); }
finally { await p.goto('about:blank').catch(() => {}); await b.close(); srv?.close(); srv?.closeAllConnections(); }
