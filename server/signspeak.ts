import { createHmac, randomBytes } from 'node:crypto';
const BASE = 'https://api.sign-speak.com/v1';

export class SignSpeakError extends Error { status: number; constructor(status: number, message: string) { super(message); this.status = status; } }

async function call(key: string, path: string, body: unknown): Promise<Response> {
  const r = await fetch(BASE + path, { method: 'POST', signal: AbortSignal.timeout(20_000), headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!r.ok) {
    const e = await r.json().catch(() => null) as { error?: { code?: string; message?: string } } | null;
    throw new SignSpeakError(r.status, `Sign-Speak: ${e?.error?.code ?? r.status} ${e?.error?.message ?? ''}`.trim());
  }
  return r;
}

/** One browser session that reads signing, transcribes the clinic and signs its words back. */
export async function openSession(key: string, avatar: boolean) {
  const r = await call(key, '/realtime/client_secrets', { session: {
    modalities: avatar ? ['slr', 'asr', 'slg'] : ['slr', 'asr'],
    slr: { model: 'iris.5.glance', interim: { model: 'iris.5.glimpse', rate_hz: 3 }, fps: 30 },
    asr: { model: 'asr.1', hint: 'An ordinary phone call.' },
    ...(avatar ? { slg: { model: 'slg.3.md', avatar: 'v2-subject-1' } } : {}),
  } });
  const s = await r.json() as { client_secret: { value: string; expires_at: number }; ice_servers: unknown[] };
  return { secret: s.client_secret.value, expiresAt: s.client_secret.expires_at, iceServers: s.ice_servers, url: `${BASE}/realtime/calls` };
}

export interface Voice { prepare(text: string, who?: 'rook' | 'line'): string; get(id: string): Promise<Buffer> | undefined }

/** Speech is made ahead of time, because one line takes one to three seconds. */
export function voice(key: string, max = 300): Voice {
  const salt = randomBytes(32), made = new Map<string, Promise<Buffer>>();
  return {
    prepare(text, who = 'rook') {
      const id = createHmac('sha256', salt).update(`${who}:${text}`).digest('hex').slice(0, 40);
      if (!made.has(id)) {
        const p = call(key, '/audio/speech', { input: text, voice: who === 'line' ? 'default-male' : 'default-female' }).then(async r => Buffer.from(await r.arrayBuffer()));
        p.catch(() => made.delete(id));
        made.set(id, p);
        if (made.size > max) made.delete(made.keys().next().value!);
      }
      return id;
    },
    get: id => made.get(id),
  };
}

/** Translates one line of the call. */
export const translator = (key: string) => async (text: string, from: string, to: string): Promise<string> =>
  (await (await call(key, '/text/translations', { text, source_language: from, target_language: to })).json() as { text: string }).text;

/** Slower but steadier than the live session. Used when the live text is missing or too short. */
export function transcriber(key: string) {
  return async (pcm: Buffer): Promise<string> => {
    const head = Buffer.alloc(44); head.write('RIFF', 0); head.writeUInt32LE(36 + pcm.length, 4); head.write('WAVEfmt ', 8); head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(1, 22); head.writeUInt32LE(16000, 24); head.writeUInt32LE(32000, 28); head.writeUInt16LE(2, 32); head.writeUInt16LE(16, 34); head.write('data', 36); head.writeUInt32LE(pcm.length, 40);
    const job = await (await call(key, '/audio/transcriptions', { model: 'asr.1', input: { data: Buffer.concat([head, pcm]).toString('base64'), mime_type: 'audio/wav' } })).json() as { id: string };
    const until = Date.now() + 12_000;
    while (Date.now() < until) {
      await new Promise(r => setTimeout(r, 250));
      const r = await fetch(`${BASE}/audio/transcriptions/${job.id}`, { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(5000) });
      if (!r.ok) throw new SignSpeakError(r.status, 'Sign-Speak: could not read the transcription');
      const t = await r.json() as { status: string; text?: string };
      if (t.status === 'completed') return t.text ?? '';
      if (t.status !== 'queued' && t.status !== 'in_progress') break;
    }
    throw new Error('transcription did not finish');
  };
}
