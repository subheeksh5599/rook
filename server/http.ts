import { timingSafeEqual } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import http from 'node:http';
import { extname, join, normalize } from 'node:path';
import { WebSocketServer, type WebSocket } from 'ws';
import { z, ZodError } from 'zod';
import { Call, type Out, type Role, type Timing } from './call.ts';
import { brief, model, type Ask } from './planner.ts';
import { digits, Leg, phoneConfig, PhoneError, toPcm, type Tap } from './phone.ts';
import { reader, type Read } from './reader.ts';
import { openSession, SignSpeakError, transcriber, translator, voice as makeVoice, type Voice } from './signspeak.ts';
import { LANGS, Tongue, type Translate } from './tongue.ts';

const text = (n: number) => z.string().trim().min(1).max(n);
const PlanIn = z.object({ name: text(60), sayDeaf: z.boolean().default(true), goal: text(300), talk: z.boolean().default(false), gender: z.enum(['f', 'm']).optional(), notes: z.string().trim().max(500).default(''), shared: z.array(z.object({ label: text(40), value: text(120) })).max(8).default([]) });
const NewCall = z.object({ plan: PlanIn, menu: z.boolean().default(true), lang: z.enum(LANGS).optional(), phone: z.object({ number: text(24), code: text(60) }).optional() });
const BriefIn = z.object({ request: text(400), name: text(60) });
const CallerMsg = z.discriminatedUnion('type', [
  z.object({ type: z.literal('plan'), plan: PlanIn }),
  z.object({ type: z.literal('start') }), z.object({ type: z.literal('accept') }), z.object({ type: z.literal('decline') }),
  z.object({ type: z.literal('heard'), text: text(600) }), z.object({ type: z.literal('signed'), text: z.string().max(600) }),
  z.object({ type: z.literal('confirm'), draftId: z.string().max(60) }), z.object({ type: z.literal('discard') }),
  z.object({ type: z.literal('choose'), text: text(400), via: z.enum(['tap', 'type']), questionId: z.string().max(60).nullable().default(null) }),
  z.object({ type: z.literal('hearing') }), z.object({ type: z.literal('line.done') }), z.object({ type: z.literal('trouble'), what: text(160) }), z.object({ type: z.literal('stop') }), z.object({ type: z.literal('hangup') }),
]);
const ClinicMsg = z.discriminatedUnion('type', [
  z.object({ type: z.literal('answer') }), z.object({ type: z.literal('callback') }), z.object({ type: z.literal('hangup') }),
  z.object({ type: z.literal('speech'), on: z.boolean() }), z.object({ type: z.literal('say'), text: text(400) }),
]);

class HttpError extends Error { status: number; constructor(status: number, m: string) { super(m); this.status = status; } }
const EMERGENCY = /\b(911|999|112|emergency|ambulance)\b/i, NO_EMERGENCY = 'Rook cannot make emergency calls. Text 911 where available, or use relay.';
const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.mp4': 'video/mp4', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2' };

export type Options = { key: string; env: Record<string, string | undefined>; version: string; voice?: Voice; ask?: Ask | null; timing?: Partial<Timing>; session?: typeof openSession; transcribe?: Read; read?: Read | null; phoneFetch?: typeof fetch; translate?: Translate; tap?: Tap; phoneSeconds?: number };

export function createServer(o: Options): http.Server {
  const voice = o.voice ?? makeVoice(o.key), ask = o.ask === undefined ? model(o.env) : o.ask, session = o.session ?? openSession, transcribe = o.transcribe ?? transcriber(o.key), translate = o.translate ?? translator(o.key), read = o.read === undefined ? reader(o.env) : o.read;
  const calls = new Map<string, Call>(), sockets = new Map<string, Record<Role, Set<WebSocket>>>();
  const phone = phoneConfig(o.env), legs = new Map<string, Leg>(), numbers = new Map<string, string>(), sound = new Map<string, Promise<Buffer>>(); let rung = 0, rungDay = '';
  const hits = new Map<string, { n: number; reset: number }>();
  const perDay = Number(o.env.MAX_SESSIONS_PER_DAY || 60); let day = '', used = 0;

  const limit = (who: string, what: string, max: number, ms: number) => {
    const k = `${what}:${who}`, now = Date.now(), h = hits.get(k);
    if (!h || h.reset < now) { hits.set(k, { n: 1, reset: now + ms }); return; }
    if (++h.n > max) throw new HttpError(429, 'Too many requests. Please try again later.');
  };
  const sweep = setInterval(() => {
    const now = Date.now();
    for (const [k, h] of hits) if (h.reset < now) hits.delete(k);
    for (const [id, c] of calls) if (now - c.touchedAt > 2 * 3600_000) { c.dispose(); for (const s of Object.values(sockets.get(id) ?? {})) for (const w of s) w.close(); calls.delete(id); sockets.delete(id); legs.delete(id); numbers.delete(id); }
  }, 60_000); sweep.unref();

  const ip = (q: http.IncomingMessage) => (o.env.TRUST_PROXY === '1' ? String(q.headers['x-forwarded-for'] ?? '').split(',').at(-1)?.trim() : '') || q.socket.remoteAddress || '?';
  const role = (c: Call, t: string): Role | null => same(t, c.tokens.caller) ? 'caller' : same(t, c.tokens.clinic) ? 'clinic' : null;
  const bearer = (q: http.IncomingMessage) => (q.headers.authorization ?? '').replace(/^Bearer /, '');
  const owned = (q: http.IncomingMessage, id: string, need: Role) => { const c = calls.get(id); if (!c || role(c, bearer(q)) !== need) throw new HttpError(404, 'No such call.'); return c; };
  const body = async (q: http.IncomingMessage) => { let s = ''; for await (const b of q) { s += b; if (s.length > 20_000) throw new HttpError(413, 'Too large.'); } try { return JSON.parse(s || '{}'); } catch { throw new HttpError(400, 'Not valid JSON.'); } };
  const json = (r: http.ServerResponse, status: number, v: unknown) => { r.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); r.end(JSON.stringify(v)); };

  async function route(q: http.IncomingMessage, r: http.ServerResponse) {
    const url = new URL(q.url ?? '/', 'http://x'), p = url.pathname, m = q.method;
    if (p === '/api/health') return json(r, 200, { ok: true, version: o.version, calls: calls.size, model: Boolean(ask), reader: Boolean(read), phone: Boolean(phone), sessionsLeftToday: day === new Date().toISOString().slice(0, 10) ? Math.max(0, perDay - used) : perDay });
    if (p === '/api/brief' && m === 'POST') { limit(ip(q), 'brief', 30, 3600_000); const b = BriefIn.parse(await body(q)); return json(r, 200, await brief(b.request, b.name, ask)); }
    if (p === '/api/calls' && m === 'POST') {
      limit(ip(q), 'call', 30, 3600_000);
      const b = NewCall.parse(await body(q));
      if (EMERGENCY.test(b.plan.goal)) throw new HttpError(422, NO_EMERGENCY);
      if (b.phone && b.lang) throw new HttpError(422, 'Translated calls work in the browser for now, not on phone lines.');
      const to = b.phone && digits(b.phone.number);
      if (b.phone) {
        limit(ip(q), 'phone', 12, 3600_000);
        if (!phone) throw new HttpError(503, 'Phone calls are not set up on this server.');
        if (!same(b.phone.code, phone.code)) throw new HttpError(403, 'That passcode is not right.');
        if (!phone.allowed.has(to!)) throw new HttpError(403, 'Rook can only ring approved numbers for now.');
        const today = new Date().toISOString().slice(0, 10); if (rungDay !== today) { rungDay = today; rung = 0; }
        if (rung >= phone.perDay) throw new HttpError(429, "Today's phone calls are used up.");
      }
      const c: Call = new Call(b.plan, { voice, ask, withMenu: b.menu && !b.phone && !b.lang, tongue: b.lang ? new Tongue(b.lang, translate) : null, transcribe, read, timing: o.timing, emit: (to, msg) => { for (const w of sockets.get(c.id)?.[to] ?? []) if (w.readyState === w.OPEN) w.send(JSON.stringify(msg)); if (to === 'clinic') legs.get(c.id)?.tell(msg); } });
      if (to) numbers.set(c.id, to);
      calls.set(c.id, c); sockets.set(c.id, { caller: new Set(), clinic: new Set() });
      return json(r, 201, { id: c.id, callerToken: c.tokens.caller, clinicToken: c.tokens.clinic });
    }
    const hit = p.match(/^\/api\/calls\/([\w-]{36})\/(session|record)$/);
    if (hit) {
      const c = owned(q, hit[1]!, 'caller');
      if (hit[2] === 'record' && m === 'GET') return json(r, 200, c.export());
      if (hit[2] === 'session' && m === 'POST') {
        limit(ip(q), 'session', Number(o.env.MAX_SESSIONS_PER_VISITOR || 20), 24 * 3600_000); // so one visitor cannot use up the day
        const today = new Date().toISOString().slice(0, 10); if (day !== today) { day = today; used = 0; }
        if (used >= perDay) throw new HttpError(429, "Today's live sessions are used up.");
        if (c.sessions >= 8) throw new HttpError(429, 'This call has opened too many sessions.');
        const { avatar } = z.object({ avatar: z.boolean().default(true) }).parse(await body(q));
        c.sessions++; used++;
        try { return json(r, 201, await session(o.key, avatar)); } catch (e) { c.sessions--; used--; throw e; }
      }
    }
    const event = p.match(/^\/api\/phone\/([\w-]{32})$/);
    if (event && m === 'POST') { const e = z.object({ status: z.string().optional(), uuid: z.string().optional() }).passthrough().parse(await body(q)); [...legs.values()].find(l => same(l.token, event[1]!))?.event(e); r.writeHead(204); return void r.end(); }
    const audio = p.match(/^\/api\/audio\/([0-9a-f]{40})$/);
    if (audio && m === 'GET') {
      const made = voice.get(audio[1]!); if (!made) throw new HttpError(404, 'No such audio.');
      const b = await made; r.writeHead(200, { 'Content-Type': 'audio/mpeg', 'Content-Length': b.length, 'Cache-Control': 'private, max-age=3600' }); return void r.end(b);
    }
    if (p.startsWith('/api/')) throw new HttpError(404, 'Not found.');
    if (m !== 'GET' && m !== 'HEAD') throw new HttpError(405, 'Not allowed.');
    await file(q, r, p);
  }

  async function file(q: http.IncomingMessage, r: http.ServerResponse, p: string) {
    let path: string; try { path = normalize(decodeURIComponent(p)); } catch { throw new HttpError(400, 'Bad path.'); }
    if (path.split('/').some(s => s.startsWith('.'))) throw new HttpError(404, 'Not found.');
    // The landing page is at /, and the app's own pages come first.
    const name = path.endsWith('/') ? path + 'index.html' : path; let full = '', s = null;
    for (const dir of path.startsWith('/clips/') ? ['assets'] : ['web', 'landing']) { full = join(dir, name); s = await stat(full).catch(() => null); if (s) break; }
    if (s?.isDirectory()) { r.writeHead(308, { Location: `${path}/` }); return void r.end(); }
    if (!s?.isFile()) throw new HttpError(404, 'Not found.');
    const h: Record<string, string | number> = { 'Content-Type': TYPES[extname(full)] ?? 'application/octet-stream', 'Accept-Ranges': 'bytes', 'Cache-Control': /\.(html|js|css|json)$/.test(full) ? 'no-cache' : 'public, max-age=3600' };
    const range = q.headers.range?.match(/^bytes=(\d*)-(\d*)$/);
    if (range && (range[1] || range[2])) {
      const start = range[1] ? Number(range[1]) : Math.max(0, s.size - Number(range[2])), end = range[1] && range[2] ? Math.min(Number(range[2]), s.size - 1) : s.size - 1;
      if (start > end) { r.writeHead(416, { 'Content-Range': `bytes */${s.size}` }); return void r.end(); }
      r.writeHead(206, { ...h, 'Content-Range': `bytes ${start}-${end}/${s.size}`, 'Content-Length': end - start + 1 });
      return void (q.method === 'HEAD' ? r.end() : createReadStream(full, { start, end }).pipe(r));
    }
    r.writeHead(200, { ...h, 'Content-Length': s.size }); q.method === 'HEAD' ? r.end() : createReadStream(full).pipe(r);
  }

  const server = http.createServer((q, r) => {
    r.setHeader('X-Content-Type-Options', 'nosniff'); r.setHeader('Referrer-Policy', 'no-referrer');
    route(q, r).catch(e => {
      const [status, msg] = e instanceof HttpError ? [e.status, e.message] : e instanceof ZodError ? [400, `${e.issues[0]?.path.join('.') || 'body'}: ${e.issues[0]?.message}`] : e instanceof SignSpeakError ? [502, e.message] : [500, 'Something went wrong.'];
      if (status >= 500) console.error(q.method, q.url?.split('?')[0], e instanceof Error ? e.message : e);
      if (r.headersSent) r.destroy(); else json(r, status, { error: msg });
    });
  });

  const wss = new WebSocketServer({ noServer: true, maxPayload: 32_768 });
  server.on('upgrade', (q, sock, head) => {
    const line = q.url?.match(/^\/phone\/([\w-]{32})$/), leg = line && [...legs.values()].find(l => same(l.token, line[1]!));
    if (leg) return wss.handleUpgrade(q, sock, head, w => leg.join(w));
    const u = new URL(q.url ?? '/', 'http://x'), c = calls.get(u.searchParams.get('call') ?? ''), who = c && role(c, u.searchParams.get('token') ?? '');
    if (u.pathname !== '/ws' || !c || !who) { sock.end('HTTP/1.1 404 Not Found\r\n\r\n'); return; }
    wss.handleUpgrade(q, sock, head, w => join_(w, c, who));
  });
  function join_(w: WebSocket, c: Call, who: Role) {
    const mine = sockets.get(c.id)![who]; mine.add(w);
    w.send(JSON.stringify(c.snapshot(who)));
    let n = 0; const refill = setInterval(() => { n = 0; }, 1000);
    w.on('close', () => { clearInterval(refill); mine.delete(w); });
    w.on('error', () => w.close());
    w.on('message', (data, binary) => {
      if (++n > 120) return w.close(1008, 'too many messages');
      c.touchedAt = Date.now();
      // Clinic microphone audio goes straight to the caller's browser, which has it transcribed.
      if (binary) { if (who === 'clinic' && !numbers.has(c.id)) carry(c, data as Buffer); return; }
      try { who === 'caller' ? fromCaller(c, CallerMsg.parse(JSON.parse(String(data)))) : fromClinic(c, ClinicMsg.parse(JSON.parse(String(data)))); }
      catch (e) { const out: Out = { type: 'error', message: e instanceof HttpError ? e.message : e instanceof ZodError || e instanceof SyntaxError ? 'That message was not understood.' : 'That did not work.' }; w.send(JSON.stringify(out)); }
    });
  }
  function carry(c: Call, pcm: Buffer) { c.pcm(pcm); for (const s of sockets.get(c.id)?.caller ?? []) if (s.readyState === s.OPEN && s.bufferedAmount < 500_000) s.send(pcm, { binary: true }); }
  const pcmOf = (id: string) => { let s = sound.get(id); if (!s) { const made = voice.get(id); s = made ? made.then(toPcm) : Promise.reject(new Error('no such audio')); s.catch(() => sound.delete(id)); sound.set(id, s); if (sound.size > 100) sound.delete(sound.keys().next().value!); } return s; };
  /** The caller approved the plan, so the phone rings now. */
  function ring(c: Call) {
    const to = numbers.get(c.id); if (!to || !phone || legs.has(c.id) || c.state !== 'plan') return c.start();
    const leg = new Leg(c, phone, pcmOf, b => carry(c, b), o.phoneFetch, o.tap, o.phoneSeconds); legs.set(c.id, leg); rung++; c.start();
    // Ring only once the opening words are ready to play.
    pcmOf(c.openingAudio()).catch(() => null).then(() => leg.dial(to)).catch(e => { console.error('phone', c.id, e instanceof Error ? e.message : e); leg.fail(e instanceof PhoneError ? e.message : 'The phone service did not answer.'); });
  }
  function fromCaller(c: Call, m: z.infer<typeof CallerMsg>) {
    switch (m.type) {
      case 'plan': if (EMERGENCY.test(m.plan.goal)) throw new HttpError(422, NO_EMERGENCY); return c.setPlan(m.plan);
      case 'start': return ring(c); case 'accept': return c.accept(); case 'decline': return c.decline();
      case 'trouble': return void console.error('signing', c.id, m.what.replace(/[^\w .,:()-]/g, ''));
      case 'heard': return c.heard(m.text); case 'hearing': return c.hearing(); case 'line.done': return c.lineDone(); case 'signed': return c.signed(m.text); case 'confirm': return c.confirm(m.draftId);
      case 'discard': return c.discard(); case 'choose': return c.choose(m.text, m.via, m.questionId); case 'stop': return c.stopVoice(); case 'hangup': return c.hangUp('caller');
    }
  }
  function fromClinic(c: Call, m: z.infer<typeof ClinicMsg>) {
    if (numbers.has(c.id)) return; // on a phone call, only the phone speaks for the other side
    switch (m.type) { case 'answer': return c.pickUp(); case 'callback': return c.callBack(); case 'hangup': return c.hangUp('clinic'); case 'speech': return c.speech(m.on); case 'say': return c.typed(m.text); }
  }
  server.on('close', () => { clearInterval(sweep); for (const c of calls.values()) c.dispose(); wss.close(); });
  return server;
}
