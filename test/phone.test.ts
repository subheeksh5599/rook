import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createVerify, generateKeyPairSync } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { WebSocket } from 'ws';
import { createServer } from '../server/http.ts';
import { Ear, jwt, phoneConfig } from '../server/phone.ts';
import { plan } from './plan.ts';

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });
const env = { VONAGE_APPLICATION_ID: 'app', VONAGE_PRIVATE_KEY: privateKey, PUBLIC_URL: 'https://rook.example', PHONE_CODE: 'open sesame', PHONE_ALLOWED: '+91 98765 43210' };
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
const until = async (f: () => unknown, what: string) => { for (let i = 0; i < 200; i++) { if (f()) return; await wait(10); } assert.fail(`never happened: ${what}`); };
const tone = (amp: number) => { const b = Buffer.alloc(640); for (let i = 0; i < 320; i++) b.writeInt16LE(Math.round(Math.sin(i / 5) * amp * 32767), i * 2); return b; };
const mp3 = spawnSync('ffmpeg', ['-loglevel', 'error', '-f', 'lavfi', '-i', 'sine=duration=0.3', '-f', 'mp3', 'pipe:1']).stdout;

async function setup(read = async () => 'We have Tuesday at 3 PM. Would that work?') {
  const sent: { url: string; method: string; body: any; auth: string }[] = [];
  const phoneFetch = (async (url: string, o: RequestInit) => { sent.push({ url, method: o.method!, body: JSON.parse(String(o.body)), auth: String((o.headers as Record<string, string>).Authorization) }); return new Response(JSON.stringify({ uuid: 'leg-1' }), { status: 201 }); }) as unknown as typeof fetch;
  const voice = { prepare: (t: string) => Buffer.from(t).toString('hex').padEnd(40, '0').slice(0, 40), get: () => Promise.resolve(mp3) };
  const s = createServer({ key: 'k', env, version: 't', voice, ask: null, read, phoneFetch }).listen(0), port = (s.address() as AddressInfo).port;
  const post = (p: string, b: unknown) => fetch(`http://127.0.0.1:${port}${p}`, { method: 'POST', body: JSON.stringify(b) });
  const start = async () => { const c = await (await post('/api/calls', { plan, phone: { number: '919876543210', code: 'open sesame' } })).json() as { id: string; callerToken: string }; const got: any[] = [], w = new WebSocket(`ws://127.0.0.1:${port}/ws?call=${c.id}&token=${c.callerToken}`); w.on('message', (d, bin) => { if (!bin) got.push(JSON.parse(String(d))); }); await until(() => got.length, 'snapshot'); w.send('{"type":"start"}'); await until(() => sent.length, 'dial'); return { w, got }; };
  /** Does what the phone service does once the phone is answered. */
  const pickUp = async () => { const token = sent[0]!.body.ncco[0].endpoint[0].uri.split('/').at(-1), got: any[] = [], w = new WebSocket(`ws://127.0.0.1:${port}/phone/${token}`, 'WSBRIDGE'); let bytes = 0; w.on('message', (d, bin) => { if (bin) { bytes += (d as Buffer).length; assert.equal((d as Buffer).length, 640); } else { const m = JSON.parse(String(d)); got.push(m); if (m.action === 'notify') w.send(JSON.stringify({ event: 'websocket:notify', payload: m.payload })); } }); await new Promise(r => w.on('open', r)); w.send('{"event":"websocket:connected"}'); return { w, got, bytes: () => bytes }; };
  return { s, sent, post, start, pickUp, event: (b: unknown) => post(`/api/phone/${sent[0]!.body.event_url[0].split('/').at(-1)}`, b), end: () => { s.close(); s.closeAllConnections(); } };
}

test('phone calls stay off until every setting is there', () => { assert.ok(phoneConfig(env)); for (const k of Object.keys(env)) assert.equal(phoneConfig({ ...env, [k]: '' }), null, k); });
test('the phone service can check who is calling', () => { const [h, p, s] = jwt('app', privateKey).split('.'); assert.ok(createVerify('RSA-SHA256').update(`${h}.${p}`).verify(publicKey, s!, 'base64url')); assert.equal(JSON.parse(Buffer.from(p!, 'base64url').toString()).application_id, 'app'); });
test('only approved numbers can be rung, and only with the passcode', async () => {
  const x = await setup(); try {
    assert.equal((await x.post('/api/calls', { plan, phone: { number: '+919876543210', code: 'guess' } })).status, 403);
    assert.equal((await x.post('/api/calls', { plan, phone: { number: '+14155550100', code: 'open sesame' } })).status, 403); assert.equal(x.sent.length, 0);
  } finally { x.end(); }
});
test('a phone call: ring, pick up, hear, ask, answer, hang up', async () => {
  const x = await setup(); try {
    const { w, got } = await x.start(); assert.equal(x.sent[0]!.body.to[0].number, '919876543210'); assert.match(x.sent[0]!.body.ncco[0].endpoint[0].uri, /^wss:\/\/rook\.example\/phone\//); assert.ok(got.some(m => m.state === 'ringing'));
    const p = await x.pickUp(); await until(() => p.bytes() > 0, 'opening words on the phone'); await until(() => got.some(m => m.type === 'voice' && /AI assistant/.test(m.text)), 'opening words on the screen');
    for (let i = 0; i < 90; i++) p.w.send(tone(0.3)); for (let i = 0; i < 40; i++) p.w.send(tone(0.001));
    await until(() => got.some(m => m.type === 'question'), 'question'); const q = got.findLast(m => m.type === 'question'); assert.equal(q.short, 'Tuesday 3 PM. OK?');
    const before = p.bytes(); w.send(JSON.stringify({ type: 'choose', text: q.options[0], via: 'tap', questionId: q.id })); await until(() => p.bytes() > before, 'answer on the phone');
    w.send('{"type":"stop"}'); await until(() => p.got.some(m => m.action === 'clear'), 'stop'); w.send('{"type":"hangup"}'); await until(() => x.sent.some(s => s.method === 'PUT' && s.body.action === 'hangup'), 'hang up'); assert.ok(got.some(m => m.state === 'done')); w.close();
  } finally { x.end(); }
});
test('no answer and hanging up are both explained to the caller', async () => {
  const x = await setup(); try { const { w, got } = await x.start(); await x.event({ status: 'ringing', uuid: 'leg-1' }); await x.event({ status: 'unanswered', uuid: 'leg-1' }); await until(() => got.some(m => m.state === 'done'), 'done'); assert.equal(got.findLast(m => m.type === 'state').result.summary, 'They did not pick up.'); w.close(); } finally { x.end(); }
  const y = await setup(); try { const { w, got } = await y.start(); const p = await y.pickUp(); await wait(30); p.w.close(); await until(() => got.some(m => m.state === 'done'), 'done'); assert.match(got.findLast(m => m.type === 'state').result.summary, /hung up/); w.close(); } finally { y.end(); }
});
test('line noise is not speech, and an echo of Rook is not an answer', () => {
  const heard: boolean[] = [], e = new Ear(on => heard.push(on), () => {}); for (let i = 0; i < 300; i++) e.hear(tone(0.008), false); for (let i = 0; i < 20; i++) e.hear(tone(0.04), true); assert.deepEqual(heard, []);
  for (let i = 0; i < 20; i++) e.hear(tone(0.3), false); for (let i = 0; i < 40; i++) e.hear(tone(0.008), false); assert.deepEqual(heard, [true, false]);
});
