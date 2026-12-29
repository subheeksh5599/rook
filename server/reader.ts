// Reads one finished sentence from its recording. Any OpenAI-compatible speech API works.
// Live recognition gives the captions. This gives the words Rook acts on.
export type Read = (pcm: Buffer) => Promise<string>;

export function wav(pcm: Buffer): Buffer {
  const h = Buffer.alloc(44); h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(16000, 24); h.writeUInt32LE(32000, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}

/** "3 p.m." and "10am" become "3 PM" and "10 AM", so both readings can be compared. */
export const tidy = (s: string) => s.trim().replace(/(\d) ?([ap])\.?m\b(\.?)/gi, (m: string, d: string, l: string, dot: string, at: number, all: string) =>
  `${d} ${l.toUpperCase()}M${dot && /^\s*([A-Z]|$)/.test(all.slice(at + m.length)) ? '.' : ''}`);

export function reader(env: Record<string, string | undefined>): Read | null {
  const key = env.STT_API_KEY || env.LLM_API_KEY, base = env.STT_BASE_URL || env.LLM_BASE_URL, name = env.STT_MODEL;
  if (!key || !base || !name) return null;
  let rest = 0;
  return async pcm => {
    if (rest > Date.now()) throw new Error('the reader is rate limited');
    const f = new FormData(); f.set('model', name); f.set('language', 'en'); f.set('temperature', '0'); f.set('file', new Blob([new Uint8Array(wav(pcm))], { type: 'audio/wav' }), 'a.wav');
    const r = await fetch(`${base.replace(/\/$/, '')}/audio/transcriptions`, { method: 'POST', signal: AbortSignal.timeout(3000), headers: { Authorization: `Bearer ${key}` }, body: f });
    if (r.status === 429) rest = Date.now() + Math.min(Number(r.headers.get('retry-after') ?? 20), 300) * 1000;
    if (!r.ok) throw new Error(`reader ${r.status}`);
    return tidy((await r.json() as { text?: string }).text ?? '');
  };
}
