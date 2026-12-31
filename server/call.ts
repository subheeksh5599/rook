// One phone call: its state, its questions and its record.
import { randomBytes, randomUUID } from 'node:crypto';
import { FIXED, Gate, Refused, type FixedId, type Line, type Plan } from './gate.ts';
import { conflict, details, facts, joinDigits, mismatch, privateItem } from './facts.ts';
import { decide, menuKey, rules, type Ask, type Decision } from './planner.ts';
import type { Read } from './reader.ts';
import type { Voice } from './signspeak.ts';
import type { Said, Tongue } from './tongue.ts';

export type State = 'plan' | 'menu' | 'hold' | 'ringing' | 'live' | 'your_turn' | 'incoming' | 'done' | 'refused' | 'followup';
export type Role = 'caller' | 'clinic';
export type Out = Record<string, unknown> & { type: string };
type Question = { id: string; heard: string; short: string; options: string[]; item: string | null; deadline: number; unsure: string | null };
type Entry = { at: number; who: 'rook' | 'clinic' | 'line' | 'system'; text: string; theirs?: string; approvalId?: string; kind?: Line['kind'] };
export type Timing = { answerMs: number; nudgeMs: number; settleMs: number; recheckMs: number; holdMs: number; menuRepeatMs: number; joinMs: number; byeMs: number; menuSettleMs: number };
export const TIMING: Timing = { answerMs: 45_000, nudgeMs: 20_000, settleMs: 550, recheckMs: 1500, holdMs: 12_000, menuRepeatMs: 8_000, joinMs: 1500, byeMs: 4000, menuSettleMs: 7000 };

// Recognition sometimes returns a service message in place of a translation.
const JUNK = /model outputs?|nothing to translate|resend the captions|as an ai\b|^\W*$/i;
/** Both people have to say goodbye before Rook ends a call. */
export const BYE = /\b(bye|goodbye|see (you|ya)( (soon|later|then|on|there)\b|[.!]?$)|talk (to you )?(soon|later)|take care)/i;
export const MENU = 'Thank you for calling Maple Street Dental. This is a practice line. For appointments, press 1. For billing, press 2. To speak to someone else, press 3.';
/** Words that mean something is still open or has changed, so the caller must see it. */
const OPEN = /\?|\$|\b(cancel\w*|instead|unless|but|except|however|only|change[ds]?|mov(e|ed|ing)|fees?|costs?|charges?|deposit|pay|bring|need|must|have to|should|please|if|not|cannot|unable|call (us|me|back)|let (us|me) know)\b|n['’]t\b/i;
const KEPT = /\b(keep|keeping|kept|booked|confirmed|scheduled|all set|down for|reserved|still (have|there|on)|stays?|see you)\b/i;
const NO = /\b(no|not|cannot|never)\b|n['’]t\b/i;
const AGAIN = 'Sorry, could you say that again, please?';
/** When the call is translated, Rook says so. */
const also = (s: string) => s.replace("I'm transcribing this call", "I'm transcribing and translating this call");
const CONNECTING = 'Thank you. Please hold while I connect you.';
const count = (s: string) => (s.match(/\d|[a-z']+/gi) ?? []).length;
const token = () => randomBytes(24).toString('base64url');

export class Call {
  readonly id = randomUUID();
  readonly tokens: Record<Role, string> = { caller: token(), clinic: token() };
  readonly createdAt = Date.now();
  readonly gate: Gate;
  readonly record: Entry[] = [];
  state: State = 'plan';
  sessions = 0;
  question: Question | null = null;
  result: { approved: string | null; confirmation: string | null; summary: string } | null = null;
  /** What was booked before they called back. It stays on screen and in the record. */
  earlier: { approved: string | null; confirmation: string } | null = null;
  touchedAt = Date.now();

  private voice: Voice; private ask: Ask | null; private emit: (to: Role, msg: Out) => void; private t: Timing;
  private withMenu: boolean; private inbound = false; private refusals = 0; private byes = { caller: false, clinic: false };
  private draft: { id: string; text: string; warning: string | null; theirs?: string; back?: string } | null = null;
  private heardParts: string[] = []; private speaking = false;
  private transcribe: ((pcm: Buffer) => Promise<string>) | undefined; private audio: Buffer[] = []; private rechecked = false; private talked = false;
  private read: Read | null; private turnNo = 0; private menuPlays = 0;
  /** The sentence being read, or just read. If they carry on after a short pause, it is read again as one. */
  private last: { end: number; pcm: Buffer; text: string | null; live: string; entry: Entry | null; open: boolean } | null = null;
  private timers = new Map<string, NodeJS.Timeout>();
  private queue: Promise<void> = Promise.resolve();
  /** Set when the other person speaks another language. */
  private tongue: Tongue | null; private spoken: Promise<void> = Promise.resolve(); private seen: string | null = null;

  constructor(plan: Plan, opts: { voice: Voice; ask: Ask | null; emit: (to: Role, msg: Out) => void; withMenu: boolean; transcribe?: Read; read?: Read | null; timing?: Partial<Timing>; tongue?: Tongue | null }) {
    this.tongue = opts.tongue ?? null; if (this.tongue) this.tongue.plan = plan;
    this.transcribe = opts.transcribe; this.read = opts.read ?? null;
    this.gate = new Gate(plan); this.voice = opts.voice; this.ask = opts.ask; this.emit = opts.emit; this.withMenu = opts.withMenu; this.t = { ...TIMING, ...opts.timing };
  }

  snapshot(role: Role): Out {
    const base = { type: 'snapshot', id: this.id, state: this.state, inbound: this.inbound, lang: this.tongue?.lang ?? null, transcript: this.record.map(e => ({ at: e.at, who: e.who, kind: e.kind, text: role === 'clinic' ? e.theirs ?? e.text : e.text, ...(e.theirs && role === 'caller' ? { theirs: e.theirs } : {}) })), result: this.result, earlier: this.earlier };
    return role === 'caller' ? { ...base, plan: this.gate.plan, question: this.question && { ...this.question, leftMs: this.question.deadline - Date.now() }, draft: this.draft, opening: this.opening() } : { ...base, callerName: this.gate.plan.name };
  }

  private opening() { const s = FIXED.open(this.gate.plan); return this.tongue ? also(s) : s; }

  // ---- caller ----
  /** The plan can change until the call starts. The caller sees the exact opening words. */
  setPlan(plan: Plan) { if (this.state !== 'plan') return; this.gate.plan = plan; if (this.tongue) this.tongue.plan = plan; this.emit('caller', { type: 'plan', opening: this.opening() }); this.after('opening', 500, () => { if (this.tongue) this.translateOpening(this.tongue); else this.openingAudio(); }); }
  private translateOpening(t: Tongue) {
    const goal = this.gate.plan.goal;
    Promise.all([t.fixed('open', this.gate.plan), t.out(goal)]).then(([theirs, s]) => { if (goal === this.gate.plan.goal) this.emit('caller', { type: 'plan', opening: this.opening(), theirs, back: s.back, warning: s.warning }); })
      .catch(e => { console.error('translate', this.id, e instanceof Error ? e.message : e); this.emit('caller', { type: 'plan', opening: this.opening(), warning: 'Rook could not translate this yet. Change it a little, or try again.' }); });
  }
  /** Makes the opening words ahead of time, so nobody picks up to silence. */
  openingAudio() { return this.voice.prepare(this.gate.allow({ kind: 'fixed', id: 'open' })); }
  start() {
    if (this.state !== 'plan') return;
    if (!this.tongue) for (const id of ['open', 'checking', 'waiting', 'followup', 'bye'] as FixedId[]) this.voice.prepare(this.gate.allow({ kind: 'fixed', id }));
    this.log('system', 'Caller approved the plan and started the call.');
    if (this.withMenu) { this.setState('menu'); this.playMenu(); } else this.setState('ringing');
  }
  accept() {
    if (this.state !== 'incoming') return;
    this.inbound = true; this.setState('live'); this.say({ kind: 'fixed', id: 'inbound' });
  }
  decline() { if (this.state === 'incoming') { this.log('system', 'Caller declined the call.'); this.setState('done'); } }

  /** A signed answer is only a draft. IRIS can misread, so the caller checks it first. */
  signed(text: string) {
    if (!this.canAnswer()) return;
    const clean = text.trim();
    if (JUNK.test(clean)) { this.draft = null; this.emit('caller', { type: 'unreadable' }); return; }
    this.draft = { id: randomUUID(), text: clean, warning: this.question ? mismatch(clean, this.question.heard) : null };
    this.emit('caller', { type: 'draft', ...this.draft });
    if (this.tongue) this.showMeaning(this.tongue, this.draft); else this.voice.prepare(clean);
  }
  confirm(draftId: string) {
    if (!this.draft || this.draft.id !== draftId || !this.canAnswer()) return;
    this.answer(this.draft.text, 'sign');
  }
  /** Adds what the other person will hear to the answer being checked. */
  private showMeaning(t: Tongue, d: { id: string; text: string; warning: string | null }) {
    t.out(d.text).then(s => { if (this.draft?.id !== d.id) return; this.seen = d.text; this.draft = { ...d, warning: d.warning ?? s.warning, theirs: s.text, back: s.back }; this.emit('caller', { type: 'draft', ...this.draft }); }).catch(() => {});
  }
  discard() { this.draft = null; this.emit('caller', { type: 'draft.cleared' }); }
  /** A tapped or typed answer is approved as shown. */
  choose(text: string, via: 'tap' | 'type', questionId: string | null) {
    if (!this.canAnswer() || (questionId && questionId !== this.question?.id)) return;
    this.answer(text, via);
  }
  stopVoice() { this.emit('clinic', { type: 'voice.stop' }); this.log('system', 'Caller stopped the voice.'); }

  // ---- clinic ----
  pickUp() {
    if (this.state !== 'ringing') return;
    this.setState('live'); this.say({ kind: 'fixed', id: 'open' });
  }
  callBack() {
    if (this.state !== 'done' && this.state !== 'followup') return;
    if (!this.tongue) this.voice.prepare(this.gate.allow({ kind: 'fixed', id: 'inbound' }));
    if (this.result?.confirmation) this.earlier = { approved: this.result.approved, confirmation: this.result.confirmation };
    this.result = null; this.refusals = 0; this.byes = { caller: false, clinic: false }; this.callFrom = Date.now(); this.setState('incoming');
  }
  speech(on: boolean) {
    this.speaking = on;
    this.emit('caller', { type: 'clinic.speech', on });
    if (this.tongue) { this.talked = true; return; } // their browser sends the words
    if (on) {
      const l = this.last, join = this.read && l && (l.text === null || (l.open && Date.now() - l.end < this.t.joinMs));
      this.talked = true; this.rechecked = false; this.turnNo++; this.audio = join ? [l.pcm] : []; this.heardParts = join && l.live ? [l.live] : [];
      if (!join) this.last = null;
      return;
    }
    if (this.read && this.listening()) return void this.readTurn(this.read);
    if (this.heardParts.length) this.settle(); else this.after('recheck', this.t.recheckMs, () => { if (!this.speaking && !this.heardParts.length) this.flush(); });
  }
  private listening() { return this.state === 'live' || this.state === 'your_turn' || (this.state === 'hold' && this.personOn); }
  /** Clinic audio, 16 kHz mono. Kept only until the sentence is understood. */
  pcm(chunk: Buffer) { if (this.speaking && this.audio.length < 750) this.audio.push(chunk); }
  /** Text from speech recognition. A sentence can arrive in parts. */
  heard(text: string) {
    // Words still arriving from the hold line are not the person who just answered.
    if (['live', 'your_turn'].includes(this.state) && !this.talked) return;
    if (this.rechecked || !text.trim() || !['menu', 'hold', 'live', 'your_turn'].includes(this.state)) return;
    if (this.read && this.listening()) return this.compare(text.trim());
    this.heardParts.push(text.trim());
    this.settle();
  }
  /** More words are on the way, so do not answer half a sentence. */
  hearing() { if (this.read && this.listening()) return; if (this.heardParts.length) this.after('settle', this.state === 'menu' ? this.t.menuSettleMs : 2500, () => this.flush()); }
  /** The practice menu has played to its end, so there is nothing more to wait for. */
  lineDone() { if (this.state === 'menu') this.after('settle', this.t.settleMs, () => this.flush()); }
  typed(text: string) { if (this.tongue) return this.foreign(this.tongue, text.trim()); if (this.state === 'live' || this.state === 'your_turn' || (this.state === 'hold' && this.personOn)) this.handle(text.trim()); }

  /** Words in their language. The caller gets the English, with the original kept beside it. */
  private foreign(t: Tongue, theirs: string) {
    if (!this.listening() || !theirs) return;
    const english = t.in(theirs); english.catch(() => {});
    this.queue = this.queue.then(async () => {
      const e = await english; if (!this.listening()) return;
      this.log(this.state === 'hold' && !this.personOn ? 'line' : 'clinic', e.text, theirs);
      await this.react(e.text); if (e.unsure && this.question?.heard === e.text) { this.unsure(e.unsure); }
    }).catch(e => { console.error('translate', this.id, e instanceof Error ? e.message : e); this.log('system', 'Rook could not translate their last words.'); if (this.listening()) this.say({ kind: 'fixed', id: 'repeat' }); });
  }

  hangUp(by: Role) {
    if (['done', 'refused', 'followup', 'plan'].includes(this.state)) return;
    this.log('system', by === 'caller' ? 'Caller ended the call.' : 'The other side hung up.');
    this.result ??= { approved: this.lastApproved(), confirmation: null, summary: by === 'caller' ? 'You ended the call.' : this.chat ? 'They ended the call.' : this.earlier ? 'They ended the call. Nothing new was booked.' : 'They hung up before it was finished.' };
    this.setState('done');
  }
  /** The phone rang but nobody could be reached. */
  notReached(why: string) { if (['done', 'refused', 'followup', 'plan'].includes(this.state)) return; this.log('system', why); this.result = { approved: null, confirmation: null, summary: why }; this.setState('done'); }
  dispose() { for (const t of this.timers.values()) clearTimeout(t); this.timers.clear(); }
  idle() { return this.queue; }

  // ---- inside ----
  private personOn = false; private callFrom = 0;
  /** A chat the caller started. Every line goes to the caller, and only a person ends it. */
  private get chat() { return Boolean(this.gate.plan.talk) && !this.inbound; }
  private get direct() { return this.inbound || this.chat; }
  private canAnswer() { return this.state === 'your_turn' || this.state === 'live'; }
  private lastApproved() { return [...this.gate.approvals.values()].filter(a => a.usedAt && a.at >= this.callFrom).at(-1)?.text ?? null; }

  private answer(text: string, via: 'sign' | 'tap' | 'type') {
    if (this.tongue && this.seen !== text.trim()) return this.checkFirst(this.tongue, text.trim(), via);
    this.seen = null;
    const a = this.gate.approve(text, via, this.question?.heard ?? null);
    this.draft = null; this.clearQuestion(); this.setState('live');
    this.say({ kind: 'approved', approvalId: a.id }); this.goodbye('caller', text);
  }

  /** Their goodbye ends the call, and a repeat of the deal needs no answer, but only if nothing in it is new to the caller. */
  private settled(text: string): 'end' | 'known' | null {
    const used = [...this.gate.approvals.values()].filter(a => a.usedAt);
    if (this.chat || this.question || !used.length || OPEN.test(text) || privateItem(text) || rules(text, this.gate.plan, [])?.action === 'finish') return null;
    // Only the latest thing the caller said yes to counts as the deal.
    const deal = used.filter(a => !NO.test(a.text)).map(a => details(`${a.text} ${a.question ?? ''}`)).filter(d => d.size).at(-1), said = details(text);
    if (this.earlier) for (const f of details(this.earlier.confirmation)) said.delete(f);
    if ([...said].some(f => !deal?.has(f))) return null;
    return BYE.test(text) ? 'end' : said.size && KEPT.test(text) ? 'known' : null;
  }

  /** When both have said goodbye, the call ends by itself. If either one carries on talking, it does not. */
  private goodbye(who: Role, text: string) {
    if (!this.direct) return;
    if (!BYE.test(text) || /\?/.test(text)) { this.byes = { caller: false, clinic: false }; clearTimeout(this.timers.get('goodbye')); return; }
    this.byes[who] = true; if (!this.byes.caller || !this.byes.clinic) return;
    this.clearQuestion();
    this.after('goodbye', this.t.byeMs, () => { if (!this.canAnswer() || this.speaking) return; this.log('system', 'Both sides said goodbye.'); this.result ??= { approved: this.lastApproved(), confirmation: null, summary: 'You both said goodbye.' }; this.setState('done'); });
  }

  /** Nothing is spoken in another language until its meaning has been compared. If a detail changed, the caller decides. */
  private checkFirst(t: Tongue, text: string, via: 'sign' | 'tap' | 'type') {
    const q = this.question?.id;
    t.out(text).then(s => {
      if (!this.canAnswer() || q !== this.question?.id) return; this.seen = text;
      if (!s.warning) return this.answer(text, via);
      this.draft = { id: randomUUID(), text, warning: s.warning, theirs: s.text, back: s.back }; this.emit('caller', { type: 'draft', ...this.draft });
    }).catch(e => { console.error('translate', this.id, e instanceof Error ? e.message : e); this.emit('caller', { type: 'error', message: 'Rook could not translate that. Please try again.' }); });
  }

  /** Reads exactly what they said between starting and stopping, so nothing from the hold line gets in. */
  private async readTurn(read: Read) {
    const pcm = Buffer.concat(this.audio), n = this.turnNo; this.audio = [];
    if (pcm.length < 32_000 * 1.05) { this.last = null; return; } // a cough or a click
    const l = this.last = { end: Date.now(), pcm, text: null as string | null, live: this.heardParts.join(' '), entry: this.last?.entry ?? null, open: true }; this.heardParts = [];
    const text = await read(pcm).then(s => s.trim()).catch(e => { console.error('reader', this.id, e instanceof Error ? e.message : e); return null; });
    if (n !== this.turnNo || !this.listening()) return;
    if (text === null) { this.last = null; this.audio = [pcm]; if (l.live) this.heardParts = [l.live]; this.flush(); return; } // the reader is down, so use the slower way
    l.text = text; if (!text || !/[a-z0-9]/i.test(text)) return;
    if (l.entry) { const from = l.entry.text; l.entry.text = text; for (const r of ['caller', 'clinic'] as Role[]) this.emit(r, { type: 'corrected', at: l.entry.at, from, text }); } else l.entry = this.note(text);
    this.queue = this.queue.then(async () => { if (n !== this.turnNo && l.open) return; await this.react(text); this.compare(''); }).catch(e => console.error('call', this.id, e instanceof Error ? e.message : e));
  }
  /** Live recognition is the second opinion. If it heard another day or time, the caller is told. */
  private compare(live: string) {
    const l = this.last; if (!l) { if (live) this.heardParts.push(live); return; }
    if (live) l.live = `${l.live} ${live}`.trim();
    if (!l.text || !l.live || this.question?.heard !== l.text || this.question.unsure) return;
    const words = (s: string) => s.toLowerCase().match(/[a-z']+|\d+/g) ?? [], known = new Set(words(l.text)), w = words(l.live);
    if (w.filter(x => known.has(x)).length < w.length * 0.6) return; // something else, such as the end of the menu
    const split = conflict(l.text, l.live); if (split) this.unsure(split);
  }
  private unsure(split: string) {
    if (!this.question) return;
    const ask = 'Sorry, could you repeat the day and time, please?';
    this.question = { ...this.question, unsure: split, options: [ask, ...this.question.options.filter(o => o !== AGAIN)] }; this.warm([ask]); this.showQuestion();
  }

  private settle() {
    this.after('settle', this.state === 'menu' ? this.t.menuSettleMs : this.t.settleMs, () => { if (!this.speaking) this.flush(); });
  }
  private flush() {
    let live = this.heardParts.join(' '); this.heardParts = [];
    if (this.state === 'menu') live = live.replace(/[.,;:]? press (?=\d|one|two|three)/gi, ', press ').replace(/; (?=for|to)\b/gi, '. ').replace(/([.!?] )([a-z])/g, (_m, a: string, b: string) => a + b.toUpperCase()); // a pause can split the menu in odd places
    const pcm = Buffer.concat(this.audio); this.audio = [];
    const seconds = pcm.length / 32_000 - 0.75;
    if (!this.transcribe || seconds < 0.4 || !['live', 'your_turn', 'hold'].includes(this.state)) { if (live) this.handle(live); return; }
    // Every sentence is read twice: live, then again from the audio. People say two to three
    // words a second, so far fewer means live recognition dropped some, and we wait for the second.
    const read = () => this.transcribe!(pcm).then(s => s.trim());
    const second = read().then(s => s || read()).catch(e => { console.error('second reading', this.id, e instanceof Error ? e.message : e); return ''; });
    this.rechecked = true;
    if (count(live) / seconds >= 1.7) { this.handle(live); void second.then(s => { if (s) this.correct(live, s); }); }
    else this.queue = this.queue.then(async () => { const s = await second; const best = count(s) >= count(live) ? s : live; if (best) { this.note(best); await this.react(best); } else if (this.state === 'live') this.say({ kind: 'fixed', id: 'repeat' }); }).catch(e => console.error('call', this.id, e instanceof Error ? e.message : e));
  }
  /** The second reading differs in a detail, or has much more in it. */
  private correct(live: string, again: string) {
    const a = facts(live), b = facts(again);
    if ([...b].every(f => a.has(f)) && [...a].every(f => b.has(f)) && count(again) < count(live) * 1.3) return;
    const split = conflict(live, again);
    if (split) {
      if (this.question?.heard === live) this.unsure(split);
      return;
    }
    if (![...a].every(f => b.has(f))) return; // the second reading lost something, so keep the first
    const entry = this.record.findLast(e => e.who === 'clinic' && e.text === live); if (!entry) return;
    entry.text = again;
    for (const r of ['caller', 'clinic'] as Role[]) this.emit(r, { type: 'corrected', at: entry.at, from: live, text: again });
    if (this.result) {
      const d = rules(again, this.gate.plan, []);
      if (d?.action === 'finish' && d.confirmation && d.confirmation !== this.result.confirmation) { this.result.confirmation = d.confirmation; for (const r of ['caller', 'clinic'] as Role[]) this.emit(r, { type: 'state', state: this.state, inbound: this.inbound, result: this.result }); }
    } else if (this.question ? this.question.heard === live : this.state === 'live' && this.record.at(-1) === entry) this.queue = this.queue.then(() => this.react(again)).catch(e => console.error('call', this.id, e instanceof Error ? e.message : e));
  }

  private handle(text: string) {
    if (!text) return;
    this.note(text);
    this.queue = this.queue.then(() => this.react(text)).catch(e => { console.error('call', this.id, e instanceof Error ? e.message : e); });
  }

  private note(text: string) { return this.log(this.state === 'menu' || (this.state === 'hold' && !this.personOn) ? 'line' : 'clinic', text); }

  private async react(text: string) {
    const from = this.state;
    if (['done', 'refused', 'followup', 'plan', 'incoming', 'ringing'].includes(from)) return;
    if (from === 'your_turn' && count(text) < 6 && /^(hello|are you (still )?there|hi|you there)\b/i.test(text)) return void this.say({ kind: 'fixed', id: 'waiting' });
    if (from === 'menu') { const k = menuKey(joinDigits(text), `${this.gate.plan.goal} ${this.gate.plan.notes}`, this.menuPlays > 1); if (k) this.press(k); return; }
    this.goodbye('clinic', text); if (this.byes.clinic && this.byes.caller) return;
    const settled = this.settled(text); if (settled === 'known') return; // they are only repeating what the caller agreed to
    if (settled === 'end') {
      const last = this.lastApproved(); this.result = { approved: last, confirmation: null, summary: `They said: “${text}”` };
      if (!last || !BYE.test(last)) this.say({ kind: 'fixed', id: 'bye' }); this.setState('done'); return;
    }
    // When the caller is in the conversation, the words go up at once.
    const quick = this.direct ? rules(text, this.gate.plan, []) : null;
    if (this.direct && (this.chat || quick?.action !== 'finish') && !(quick?.action === 'wait' && (/^(hello|hi|hey)\W*$/i.test(text) || !/\?|how are you/i.test(text)))) this.turn({ action: 'ask', short: text, options: [] }, text);
    const heard = this.record.filter(e => e.who !== 'system').map(e => `${e.who}: ${e.text}`);
    const spoken = this.record.filter(e => e.kind === 'approved').map(e => e.text);
    const d = await decide(text, this.gate.plan, heard, spoken, from === 'hold' ? null : this.ask);
    if (this.state !== from && !(this.direct && this.state === 'your_turn')) return;
    if (from === 'hold') { if (!this.personOn || d.action === 'hold') return; this.setState('live'); }
    // A line Rook would say from the plan is checked too, and goes to the caller if a detail changed.
    if (this.tongue && d.action === 'answer') { const s: Said | null = await this.tongue.out(d.text).catch(() => null); if (this.state !== from && this.state !== 'live') return; if (!s || s.warning) return this.turn({ action: 'ask', short: text, options: [d.text, AGAIN] }, text); }
    this.act(d, text);
  }

  private act(d: Decision, heard: string) {
    if (d.action === 'finish' && !this.chat && (d.confirmation || !this.inbound)) {
      this.clearQuestion();
      this.result = { approved: this.lastApproved(), confirmation: d.confirmation, summary: d.summary };
      this.say({ kind: 'fixed', id: 'bye' }); this.setState('done'); return;
    }
    if (d.action === 'refusing' && !this.chat) {
      this.clearQuestion();
      if (this.refusals++ === 0) { this.setState('live'); this.say({ kind: 'fixed', id: 'persist' }); return; }
      this.say({ kind: 'fixed', id: 'refused' });
      this.result = { approved: this.lastApproved(), confirmation: null, summary: 'They would not continue with an AI assistant.' };
      this.setState('refused'); return;
    }
    if (this.direct) { if (d.action === 'ask' && this.question) { this.question = { ...this.question, short: d.short, options: d.options.length ? d.options : [AGAIN], item: d.item ?? null }; this.showQuestion(); } return; }
    if (d.action === 'hold') { this.personOn = true; this.clearQuestion(); this.setState('hold'); return; }
    if (d.action === 'answer') {
      try { this.say({ kind: 'plan', text: d.text }); return; }
      catch (e) { if (!(e instanceof Refused)) throw e; this.turn({ action: 'ask', short: heard.length > 90 ? heard.slice(0, 89) + '…' : heard, options: [AGAIN] }, heard); return; }
    }
    if (d.action === 'ask') this.turn({ ...d, options: d.options.length ? d.options : [AGAIN] }, heard);
  }

  private turn(d: Extract<Decision, { action: 'ask' }>, heard: string) {
    const already = this.state === 'your_turn';
    if (!this.direct && !already) this.say({ kind: 'fixed', id: 'checking' });
    this.draft = null;
    this.question = { id: randomUUID(), heard, short: d.short, options: d.options, item: d.item ?? null, deadline: Date.now() + this.t.answerMs * (this.direct ? 2 : 1), unsure: null };
    this.setState('your_turn');
    this.warm(d.options);
    this.showQuestion();
    this.after('nudge', this.direct ? 5000 : this.t.nudgeMs, () => { if (this.state === 'your_turn') this.say({ kind: 'fixed', id: this.direct ? 'checking' : 'waiting' }); });
    this.after('answer', this.t.answerMs * (this.direct ? 2 : 1), () => {
      if (this.state !== 'your_turn') return;
      this.clearQuestion(); this.say({ kind: 'fixed', id: 'followup' });
      this.result = { approved: this.lastApproved(), confirmation: null, summary: `Not answered in time: ${heard}` };
      this.setState('followup');
    });
  }

  private warm(lines: string[]) { for (const l of lines) if (this.tongue) this.tongue.out(l).catch(() => {}); else this.voice.prepare(l); }
  private showQuestion() { if (this.question) this.emit('caller', { type: 'question', ...this.question, leftMs: this.question.deadline - Date.now() }); }
  private clearQuestion() {
    for (const k of ['nudge', 'answer']) { clearTimeout(this.timers.get(k)); this.timers.delete(k); }
    if (this.question) { this.question = null; this.emit('caller', { type: 'question.cleared' }); }
  }

  /** Every spoken word goes through here, and through the gate. */
  private say(line: Line) {
    const said = this.gate.allow(line), text = this.tongue && line.kind === 'fixed' ? also(said) : said;
    if (this.tongue) return this.sayTheirs(this.tongue, line, text);
    if (this.last) this.last.open = false;
    const audio = this.voice.prepare(text);
    const approvalId = line.kind === 'approved' ? line.approvalId : undefined;
    this.record.push({ at: Date.now(), who: 'rook', text, kind: line.kind, ...(approvalId ? { approvalId } : {}) });
    const msg = { type: 'voice', text, audio: `/api/audio/${audio}`, kind: line.kind };
    this.emit('clinic', msg); this.emit('caller', { ...msg, approvalId });
  }

  /** Same words, their language, spoken by their own browser. Lines stay in order. */
  private sayTheirs(t: Tongue, line: Line, text: string) {
    const approvalId = line.kind === 'approved' ? line.approvalId : undefined, e: Entry = { at: Date.now(), who: 'rook', text, kind: line.kind, ...(approvalId ? { approvalId } : {}) }; this.record.push(e);
    const made = line.kind === 'fixed' ? t.fixed(line.id, this.gate.plan) : t.out(text).then(s => s.text); made.catch(() => {});
    this.spoken = this.spoken.then(async () => {
      e.theirs = await made; const msg = { type: 'voice', kind: line.kind, lang: t.lang };
      this.emit('clinic', { ...msg, text: e.theirs }); this.emit('caller', { ...msg, text, theirs: e.theirs, approvalId });
    }).catch(err => { console.error('translate', this.id, err instanceof Error ? err.message : err); this.emit('caller', { type: 'error', message: 'Rook could not translate that line, so it was not spoken.' }); });
  }

  private log(who: Entry['who'], text: string, theirs?: string): Entry {
    const e: Entry = { at: Date.now(), who, text, ...(theirs ? { theirs } : {}) }; this.record.push(e);
    this.emit('caller', { type: 'said', ...e }); this.emit('clinic', { type: 'said', ...e, text: theirs ?? text });
    return e;
  }
  private setState(s: State) {
    this.state = s; this.touchedAt = Date.now();
    if (s === 'ringing' || s === 'incoming') { this.talked = false; this.heardParts = []; this.last = null; }
    if (['done', 'refused', 'followup'].includes(s)) { this.clearQuestion(); this.dispose(); this.inbound = false; this.personOn = false; this.heardParts = []; this.audio = []; this.last = null; this.draft = null; }
    for (const r of ['caller', 'clinic'] as Role[]) this.emit(r, { type: 'state', state: s, inbound: this.inbound, result: this.result, earlier: this.earlier });
  }
  private after(name: string, ms: number, fn: () => void) { clearTimeout(this.timers.get(name)); const t = setTimeout(() => { this.timers.delete(name); fn(); }, ms); t.unref(); this.timers.set(name, t); }

  // ---- the practice clinic's automatic line ----
  private playLine(text: string) { this.emit('caller', { type: 'line.audio', text, audio: `/api/audio/${this.voice.prepare(text, 'line')}` }); }
  /** Rook chooses from what it hears. If it has not understood the practice menu after two plays, it uses the menu's own text, so nobody waits forever. */
  private playMenu() {
    this.menuPlays++; this.playLine(MENU);
    this.after('menu', this.t.menuRepeatMs + 11_000, () => {
      if (this.state !== 'menu') return; if (this.menuPlays < 2) return this.playMenu();
      this.log('system', 'Rook could not hear the menu clearly, so it used the practice menu’s written text.'); console.error('menu not heard', this.id);
      this.press(menuKey(MENU, `${this.gate.plan.goal} ${this.gate.plan.notes}`) ?? '3');
    });
  }
  private press(keys: string) {
    this.log('system', `Pressed ${keys}.`); this.emit('caller', { type: 'pressed', keys });
    if (keys === '2') { if (this.menuPlays < 2) return this.playMenu(); }
    clearTimeout(this.timers.get('menu')); this.setState('hold'); this.playLine(CONNECTING);
    this.after('hold', this.t.holdMs, () => { if (this.state === 'hold') this.setState('ringing'); });
  }

  export() {
    return { id: this.id, createdAt: this.createdAt, state: this.state, plan: { ...this.gate.plan, shared: this.gate.plan.shared.map(s => s.label) }, result: this.result, earlier: this.earlier, transcript: this.record, approvals: [...this.gate.approvals.values()] };
  }
}
