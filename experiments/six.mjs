// Checks problems people found by hand: a settled goodbye, the whole request, the whole phone menu, the microphone note, and the avatar's first moment.
// Usage: node experiments/six.mjs [dentist|dentista|mum] [base url]
import { quietMic } from './quiet.mjs';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { createServer } from '../server/http.ts';
try { process.loadEnvFile('.env'); } catch {}
const [kind = 'dentist', given] = process.argv.slice(2), out = 'experiments/out/six'; await mkdir(out, { recursive: true });
const srv = given ? null : createServer({ key: process.env.SIGN_SPEAK_API_KEY, env: { ...process.env, STT_MODEL: '' }, version: 'six' }).listen(0), base = given ?? `http://localhost:${srv.address().port}`;
const noMic = kind !== 'dentista', b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio', ...(noMic ? ['--deny-permission-prompts'] : quietMic)] }), ctx = await b.newContext({ viewport: { width: 1280, height: 800 } }), p = await ctx.newPage();
if (noMic) await p.addInitScript(() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('no', 'NotAllowedError')); });
const t0 = Date.now(), at = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(1) + 's', ...a), me = p.locator('.caller'), them = p.locator('.other'), errs = () => them.locator('.err').allInnerTexts(); let bad = 0; const check = (ok, what) => { at(ok ? 'PASS' : 'FAIL', what); if (!ok) bad++; };
p.on('pageerror', e => !/getUserMedia/.test(e.message) && check(false, `page error ${e.message}`));
const tap = (s, t) => s.locator('button', { hasText: t }).first().click({ timeout: 30000 }), quiet = async () => { await p.waitForTimeout(kind === 'dentista' ? 2500 : 9000); if (!noMic) await them.getByText(/Just talk|Hable normalmente/).waitFor({ timeout: 60000 }); };
const say = async t => { await them.locator('form input').fill(t); await them.locator('form button').click(); };
const signs = async (t, re) => { for (let i = 0; i < 5; i++) { await tap(me, t); await me.getByRole('button', { name: 'Not that' }).waitFor({ timeout: 30000 }); const s = await me.locator('.q').first().innerText(); at('read:', s); if (re.test(s)) return me.getByRole('button', { name: 'Say it', exact: true }).first().click(); await me.getByRole('button', { name: 'Not that' }).click(); } throw new Error('never read'); };
const avatar = async name => { // the darkest the box gets in the first two seconds after switching it on
  await p.evaluate(() => { window.dim = []; const f = () => { const c = document.querySelector('.stage canvas'); if (c) { const s = document.createElement('canvas'); s.width = 8; s.height = 6; const x = s.getContext('2d'); x.drawImage(c, 0, 0, 8, 6); const d = x.getImageData(0, 0, 8, 6).data; let n = 0; for (let i = 0; i < d.length; i += 4) n += (d[i] + d[i + 1] + d[i + 2]) / 3 * (d[i + 3] / 255); window.dim.push(Math.round(n / 48)); } requestAnimationFrame(f); }; f(); });
  await me.getByRole('radio', { name: 'Sign language' }).click(); await p.waitForTimeout(60); await p.screenshot({ path: `${out}/${name}-first.png` }); await p.waitForTimeout(2200); await p.screenshot({ path: `${out}/${name}-later.png` }); const d = await p.evaluate(() => window.dim); check(d.length > 20 && Math.min(...d) > 60, `avatar is never dark: lowest ${Math.min(...d)}, highest ${Math.max(...d)}, in ${d.length} frames`); };
try {
  await p.goto(`${base}/try/`); await p.locator(`[data-kind=${kind}]`).click(); await me.getByRole('button', { name: 'Call now' }).waitFor({ timeout: 90000 }); at(await me.locator('.main > .fine').first().innerText());
  if (kind !== 'mum') { const o = await me.locator('[data-opening]').innerText(); check(/to next week, in the afternoon/.test(o), o); }
  if (kind === 'dentista') { const l = me.locator('[data-theirs] .theirs'); await l.waitFor({ timeout: 20000 }); check(/tarde/.test(await l.innerText()), await l.innerText()); }
  await me.getByRole('button', { name: 'Call now' }).click(); await them.getByRole('button', { name: kind === 'dentista' ? /Contestar/ : 'Answer' }).click({ timeout: 90000 });
  if (kind === 'dentist') { const l = (await me.locator('.talk li.line').allInnerTexts()).join(' ').replace(/\n/g, ' '); check(/press 1.*press 2.*press 3/i.test(l), l); }
  if (noMic) { await p.waitForTimeout(600); check((await errs()).length === 1, `microphone note shows: ${await errs()}`); } await quiet();
  if (kind === 'mum') { await say('Hi love! How are you?'); await p.waitForTimeout(400); check((await errs()).length === 0, 'microphone note goes after typing'); await me.locator('.q').first().waitFor(); await avatar('mum'); await signs('I am happy to talk', /happy|glad/i); }
  else {
    const es = kind === 'dentista'; await say(es ? 'Tenemos el martes a las 3 de la tarde. ¿Le viene bien?' : 'We have Tuesday at 3 PM. Would that work?'); await me.locator('.q').first().waitFor({ timeout: 30000 }); check((await errs()).length === 0, 'microphone note goes after typing'); await avatar(kind); await signs('Yes, I can come on Tuesday', /tuesday/i); await quiet();
    await say(es ? 'Perfecto, queda reservado. Su número de confirmación es 4719.' : 'Great, that is booked. Your confirmation number is 4719.'); await me.getByText('4719', { exact: true }).waitFor({ timeout: 20000 }); await p.waitForTimeout(3000);
    await them.getByRole('button', { name: es ? /Call them back/ : 'Call them back' }).click(); await me.getByRole('button', { name: 'Answer' }).click(); await quiet(); check((await errs()).length === 0, 'microphone note stays away in the call back');
    await say(es ? 'Hola, se quedó libre un hueco el lunes a las 10 de la mañana. ¿Lo quiere?' : 'Hi, Monday at 10 AM just opened up. Would you like it?'); await me.locator('.q').first().waitFor({ timeout: 30000 }); await signs('I can not come on Monday.', /(can't|can’t|cannot|not).*monday/i); await quiet();
    let again = false; const n = await me.locator('.talk li').count(); await say(es ? 'De acuerdo, mantenemos el martes a las 3 de la tarde. Adiós.' : 'No problem, we\'ll keep Tuesday at 3 PM. Goodbye.'); for (let i = 0; i < 100 && !await me.getByRole('heading', { name: 'Call ended' }).count(); i++) { if (await me.locator('.ask .q').count()) again = true; await p.waitForTimeout(80); }
    check(!again && await me.getByRole('heading', { name: 'Call ended' }).count() === 1, 'the settled goodbye ends the call and Maya is not asked again'); check(await me.getByText('4719', { exact: true }).count() === 1, '4719 is still on screen'); await p.waitForTimeout(500); await p.screenshot({ path: `${out}/${kind}-end.png` }); at((await me.locator('.main').innerText()).replace(/\n+/g, ' / ').slice(0, 420));
  }
} catch (e) { check(false, `STUCK ${e.message.split('\n')[0]}`); await p.screenshot({ path: `${out}/stuck.png` }); }
finally { if (process.env.STILL) await p.evaluate(() => document.querySelector('.stage canvas')?.toDataURL('image/webp', .85)).then(d => d && writeFile('web/signer.webp', Buffer.from(d.split(',')[1], 'base64'))).catch(() => {}); await p.goto('about:blank').catch(() => {}); await b.close(); srv?.close(); srv?.closeAllConnections(); console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exitCode = bad ? 1 : 0; }
