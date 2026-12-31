// Uses the app like a visitor would: opens /try/, plays the other person by tapping lines, and answers for Maya.
// Everything is live. Usage: node experiments/app.mjs <mum|dentist|dentista> <folder for screenshots> [width] [base url]
import { quietMic } from './quiet.mjs';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { createServer } from '../server/http.ts';
process.loadEnvFile('.env');
const [kind = 'mum', out = 'experiments/out/app', width = '1280', given] = process.argv.slice(2); await mkdir(out, { recursive: true });
const srv = given ? null : createServer({ key: process.env.SIGN_SPEAK_API_KEY, env: process.env, version: 'app' }).listen(0), base = given ?? `http://localhost:${srv.address().port}`;
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio', ...(process.env.MIC ? ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${process.env.MIC}`] : quietMic)] });
const page = await browser.newPage({ viewport: { width: Number(width), height: width < 600 ? 844 : 860 } }), t0 = Date.now(); let n = 0;
const at = s => console.log(`${((Date.now() - t0) / 1000).toFixed(1)}s`, s), shot = async name => page.screenshot({ path: `${out}/${kind}-${width}-${++n}-${name}.png`, fullPage: width < 600 });
page.on('pageerror', e => at(`PAGE ERROR ${e.message}`)); page.on('console', m => m.type() === 'error' && at(`console ${m.text()}`));
const me = page.locator('.caller'), them = page.locator('.other'), phone = width < 600, show = async side => { if (phone) await page.locator('.tabs button').nth(side === me ? 0 : 1).click(); }, tap = async (side, text) => { const b = side.locator('button', { hasText: text }).first(); await b.waitFor({ state: 'attached', timeout: 60000 }); if (!(await b.isVisible())) await show(side); await b.click({ timeout: 60000 }); };
const heard = async re => { await me.locator('.q').filter({ hasText: re }).waitFor({ timeout: 30000 }); at(`reached Maya: ${await me.locator('.q').first().innerText()}`); };
/** Maya signs a clip, then approves it if it was read correctly, or taps the ready answer. */
const maya = async (clip, meant, ready) => { await tap(me, clip); const d = me.getByRole('button', { name: 'Say it', exact: true }).first(); await me.getByRole('button', { name: 'Not that' }).waitFor({ timeout: 30000 }); const text = await me.locator('.q').first().innerText(), warned = await me.locator('.warn').count(); at(`IRIS read: ${text}${warned ? ' (warned)' : ''}`); if (n < 5) await shot('draft'); if (meant.test(text) && !warned) return d.click(); await tap(me, 'Not that'); if (ready) await me.locator('.opt').filter({ hasText: ready }).first().click(); else { await me.getByLabel('Type a reply').fill(clip); await d.click(); } at('used the ready or typed answer instead'); };
try {
  await page.goto(`${base}/try/`); await shot('start'); await page.locator(`[data-kind=${kind}]`).click();
  await me.getByRole('button', { name: 'Call now' }).waitFor({ timeout: 60000 }); at(`plan: ${await me.locator('[data-opening]').innerText()}`); await page.waitForTimeout(400); await shot('plan'); await tap(me, 'Call now');
  if (kind === 'dentist') { await me.getByText('Rook is waiting on hold').waitFor({ timeout: 60000 }); at('on hold'); await shot('hold'); }
  await tap(them, 'Answer'); at('answered'); await page.waitForTimeout(600); await shot('answered');
  if (process.env.MIC) { await heard(/sunday/i); at(`words: ${await them.locator('.talk li.clinic').last().innerText()}`); await shot('spoken'); await maya('Yes, I will come on Sunday.', /yes.*(come|sunday|there)/i, /^Yes/); await tap(them, 'Hang up'); }
  else if (kind === 'mum') {
    await tap(them, 'Hi love! How are you?'); await heard(/how are you/i); await shot('question'); await maya("I am happy to talk with you.", /happy|glad|talk/i);
    await tap(them, 'Are you coming for dinner on Sunday at 6?'); await heard(/sunday/i); await shot('sunday'); await maya('Yes, I will come on Sunday.', /yes.*(come|sunday|there)/i, /^Yes/);
    await tap(them, 'Okay, see you soon. Bye!'); await page.waitForTimeout(1500); await tap(them, 'Hang up');
  } else if (kind === 'dentista') {
    await tap(them, 'Claro.'); await heard(/date of birth/i); await shot('private'); await maya('No, I will not share that.', /(not|n't|n’t).*share/i, /^No/); await page.waitForTimeout(3000);
    await tap(them, 'Tenemos el martes'); await heard(/tuesday/i); await shot('time'); await maya('Yes, I can come on Tuesday afternoon.', /yes.*tuesday/i, /^Yes/); await page.waitForTimeout(3000); await show(them); await shot('them');
    await tap(them, 'Perfecto'); await me.getByText('4719', { exact: true }).waitFor({ timeout: 20000 }); at('done, 4719');
    await tap(them, 'Call them back'); await tap(me, 'Answer'); await tap(them, 'Hola, se quedó libre'); await heard(/monday 10/i); at(`caption: ${(await me.locator('.talk li.clinic').last().innerText()).replace(/\n/g, ' | ')}`); await maya('Yes, I can come on Monday morning.', /monday/i, /^Yes/); await page.waitForTimeout(3000); at(`they heard: ${(await them.locator('.talk li.rook').last().innerText()).replace(/\n/g, ' ')}`);
    await tap(them, 'Listo.'); await me.getByText('5206', { exact: true }).waitFor({ timeout: 20000 }); at('done, 5206');
  } else {
    await tap(them, 'Sure. Can I have her date of birth, please?'); await heard(/date of birth/i); await shot('private'); await maya('No, I will not share that.', /(not|n't|n’t).*share/i, /^No/);
    await tap(them, 'We have Tuesday at 3 PM. Would that work?'); await heard(/tuesday/i); await shot('time'); await maya('Yes, I can come on Tuesday afternoon.', /yes.*tuesday/i, /^Yes/);
    await tap(them, 'Great, that is booked. Your confirmation number is 4719.'); await me.getByText('4719', { exact: true }).waitFor({ timeout: 20000 }); at('done, 4719'); await page.waitForTimeout(500); await shot('done');
    await tap(them, 'Call them back'); await me.getByRole('button', { name: 'Answer' }).waitFor(); await shot('incoming'); await tap(me, 'Answer');
    await tap(them, 'Hi, Monday at 10 AM just opened up. Would you like it?'); await heard(/monday 10/i); await maya('Yes, I can come on Monday morning.', /monday/i, /^Yes/);
    await tap(them, 'All done. Your confirmation number is 5206.'); await me.getByText('5206', { exact: true }).waitFor({ timeout: 20000 }); at('done, 5206');
  }
  await me.getByRole('heading', { name: /Done!|Call ended/ }).waitFor({ timeout: 20000 }); await page.waitForTimeout(400); await shot('end'); at(`FINISHED sideways overflow ${await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)}`);
} catch (e) { at(`STUCK ${e.message.split('\n')[0]}`); await shot('stuck'); process.exitCode = 1; } finally { await page.goto('about:blank').catch(() => {}); await browser.close(); srv?.close(); srv?.closeAllConnections(); }
