// Rings an ordinary phone and carries the sound both ways. The phone is the "clinic" side of a call.
import { spawn } from 'node:child_process';
import { createSign, randomBytes, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { WebSocket } from 'ws';
import type { Call, Out } from './call.ts';

export class PhoneError extends Error {}
export type PhoneConfig = { appId: string; key: string; from: string; url: string; allowed: Set<string>; code: string; perDay: number };
export const digits = (s: string) => s.replace(/\D/g, '');

/** Every setting must be present, or phone calls stay off. */
export function phoneConfig(env: Record<string, string | undefined>): PhoneConfig | null {
  const { VONAGE_APPLICATION_ID: appId, PUBLIC_URL: url, PHONE_CODE: code, PHONE_ALLOWED: list } = env;
  const key = env.VONAGE_PRIVATE_KEY?.replace(/\\n/g, '\n') || (env.VONAGE_PRIVATE_KEY_PATH ? readFileSync(env.VONAGE_PRIVATE_KEY_PATH, 'utf8') : '');
  const allowed = new Set((list ?? '').split(',').map(digits).filter(Boolean));
  if (!appId || !key || !url || !code || !allowed.size) return null;
  return { appId, key, url: url.replace(/\/$/, ''), code, allowed, from: digits(env.VONAGE_FROM || '12345678901'), perDay: Number(env.PHONE_CALLS_PER_DAY || 30) };
}

const b64 = (v: unknown) => Buffer.from(JSON.stringify(v)).toString('base64url');
export function jwt(appId: string, key: string): string {
  const now = Math.floor(Date.now() / 1000), head = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({ application_id: appId, iat: now, nbf: now, exp: now + 300, jti: randomUUID() })}`;
  return `${head}.${createSign('RSA-SHA256').update(head).sign(key, 'base64url')}`;
}

/** Sign-Speak speaks in MP3. The phone line needs plain 16 kHz sound. */
export const toPcm = (mp3: Buffer) => new Promise<Buffer>((ok, no) => {
  const p = spawn('ffmpeg', ['-loglevel', 'error', '-i', 'pipe:0', '-f', 's16le', '-ar', '16000', '-ac', '1', 'pipe:1']), out: Buffer[] = [];
  p.stdout.on('data', d => out.push(d)); p.on('error', no); p.on('close', c => (c === 0 ? ok(Buffer.concat(out)) : no(new Error(`ffmpeg ${c}`)))); p.stdin.on('error', () => {}); p.stdin.end(mp3);
});

const FRAME = 640; // 20 ms
const NO_ANSWER: Record<string, string> = { busy: 'Their line was busy.', unanswered: 'They did not pick up.', timeout: 'They did not pick up.', rejected: 'The call was rejected.', failed: 'The call did not go through.', cancelled: 'The call was cancelled.' };

/** Finds where speech starts and stops on a phone line, which is noisier than a microphone. */
export class Ear {
  private talking = false; private loud = 0; private quiet = 0; private floor = 0.004; private before: Buffer[] = [];
  private on: (talking: boolean) => void; private give: (pcm: Buffer) => void;
  constructor(on: (talking: boolean) => void, give: (pcm: Buffer) => void) { this.on = on; this.give = give; }
  hear(pcm: Buffer, rookTalking: boolean) {
    const n = pcm.length >> 1; if (!n) return; let e = 0; for (let i = 0; i < n; i++) { const v = pcm.readInt16LE(i * 2) / 32768; e += v * v; }
    const level = Math.sqrt(e / n), ms = n / 16;
    if (!this.talking) this.floor += (Math.min(level, 0.03) - this.floor) * (level < this.floor ? 0.2 : 0.01);
    // While Rook talks, only a clear voice counts, so an echo is not taken for an answer.
    if (level > Math.max(rookTalking && !this.talking ? 0.05 : 0.01, this.floor * 3)) { this.loud += ms; this.quiet = 0; } else { this.quiet += ms; if (!this.talking && this.quiet > 60) this.loud = 0; }
    if (!this.talking) { this.before.push(pcm); if (this.before.length > 20) this.before.shift(); if (this.loud >= 80) { this.talking = true; this.on(true); for (const b of this.before.splice(0)) this.give(b); } return; }
    this.give(pcm); if (this.quiet >= 600) this.stop();
  }
  stop() { if (this.talking) { this.talking = false; this.loud = 0; this.on(false); } }
}

/** Hears both sides of the line. Only the recording script uses it. */
export type Tap = (from: 'them' | 'rook' | 'stop', pcm: Buffer) => void;

export class Leg {
  private maxSeconds: number;
  readonly token = randomBytes(24).toString('base64url');
  private ws: WebSocket | null = null; private uuid: string | null = null; private over = false; private tap?: Tap; private playing = 0; private line: Promise<void> = Promise.resolve(); private turn = 0;
  private c: Call; private cfg: PhoneConfig; private audio: (id: string) => Promise<Buffer>; private pcm: (b: Buffer) => void; private http: typeof fetch; private ear: Ear;
  constructor(c: Call, cfg: PhoneConfig, audio: (id: string) => Promise<Buffer>, pcm: (b: Buffer) => void, http: typeof fetch = fetch, tap?: Tap, maxSeconds = 900) {
    this.tap = tap; this.maxSeconds = maxSeconds; this.c = c; this.cfg = cfg; this.audio = audio; this.pcm = pcm; this.http = http; this.ear = new Ear(on => c.speech(on), b => this.pcm(b));
  }
  private api(path: string, method: string, body: unknown) { return this.http(`https://api.nexmo.com/v1/calls${path}`, { method, signal: AbortSignal.timeout(15_000), headers: { Authorization: `Bearer ${jwt(this.cfg.appId, this.cfg.key)}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); }

  async dial(to: string) {
    if (this.over) return;
    const events = [`${this.cfg.url}/api/phone/${this.token}`];
    const r = await this.api('', 'POST', { to: [{ type: 'phone', number: to }], from: { type: 'phone', number: this.cfg.from }, event_url: events, ringing_timer: 45, length_timer: this.maxSeconds,
      ncco: [{ action: 'connect', eventUrl: events, endpoint: [{ type: 'websocket', uri: `${this.cfg.url.replace(/^http/, 'ws')}/phone/${this.token}`, 'content-type': 'audio/l16;rate=16000', headers: {} }] }] });
    const j = await r.json().catch(() => ({})) as { uuid?: string; title?: string; detail?: string; error_title?: string };
    if (!r.ok || !j.uuid) throw new PhoneError(`The phone service refused the call: ${j.detail ?? j.title ?? j.error_title ?? r.status}`);
    this.uuid = j.uuid; if (this.over) void this.drop();
  }
  /** What the phone service says about the ringing phone. The sound connection reports separately, so only the phone counts. */
  event(e: { status?: string; uuid?: string }) {
    if (this.uuid && e.uuid && e.uuid !== this.uuid) { if (e.status === 'failed' || e.status === 'unanswered') this.fail('The sound connection did not open.'); return; }
    if (e.status && e.status in NO_ANSWER) this.fail(NO_ANSWER[e.status]!); else if (e.status === 'completed') { this.over = true; this.c.hangUp('clinic'); }
  }
  fail(why: string) { if (this.over) return; this.c.notReached(why); void this.drop(); }

  /** The phone was answered and its sound is connected. */
  join(ws: WebSocket) {
    if (this.ws || this.over) return ws.close(1000); this.ws = ws;
    ws.on('message', (d, binary) => {
      if (binary) { this.tap?.('them', d as Buffer); return this.ear.hear(d as Buffer, this.playing > 0); }
      let m: { event?: string; payload?: { n?: number } }; try { m = JSON.parse(String(d)); } catch { return; }
      if (m.event === 'websocket:notify') this.playing = Math.max(0, this.playing - 1);
      if (m.event === 'websocket:cleared') this.playing = 0;
      if (this.over && !this.playing) this.close();
    });
    ws.on('close', () => { this.ear.stop(); this.ws = null; if (!this.over) { this.over = true; this.c.hangUp('clinic'); } });
    ws.on('error', () => ws.close());
    this.c.pickUp();
  }
  /** Everything the call sends to the other side comes through here. */
  tell(m: Out) {
    if (m.type === 'voice') { const n = this.turn; this.playing++; const sound = this.audio(String(m.audio).split('/').at(-1)!); sound.catch(() => {}); this.line = this.line.then(async () => { const b = await sound.catch(e => { console.error('phone sound', this.c.id, e instanceof Error ? e.message : e); return null; }); if (!this.ws || !b || n !== this.turn) { if (n === this.turn) this.playing = Math.max(0, this.playing - 1); return; } this.tap?.('rook', b); for (let i = 0; i < b.length; i += FRAME) { const f = b.subarray(i, i + FRAME); this.ws.send(f.length === FRAME ? f : Buffer.concat([f, Buffer.alloc(FRAME - f.length)])); } this.ws.send(JSON.stringify({ action: 'notify', payload: { n } })); }); }
    if (m.type === 'voice.stop') this.hush();
    if (m.type === 'state' && ['done', 'refused', 'followup'].includes(String(m.state)) && !this.over) {
      this.over = true; if (!this.ws) return void this.drop();
      void this.line.then(() => { if (!this.playing) this.close(); }); setTimeout(() => this.close(), 12_000).unref(); // let the goodbye finish
    }
  }
  private hush() { this.tap?.('stop', Buffer.alloc(0)); this.turn++; this.playing = 0; this.ws?.send(JSON.stringify({ action: 'clear' })); }
  private close() { this.ws?.close(1000); this.ws = null; void this.drop(); }
  private async drop() { this.over = true; const id = this.uuid; if (!id) return; this.uuid = null; await this.api(`/${id}`, 'PUT', { action: 'hangup' }).catch(e => console.error('phone hangup', e instanceof Error ? e.message : e)); }
}
