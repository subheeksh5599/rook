// The only path to the voice. Nothing is spoken unless this file allows it.
import { randomUUID } from 'node:crypto';
import { COMMITS, facts, privateItem } from './facts.ts';

export type Shared = { label: string; value: string };
export type Plan = { name: string; sayDeaf: boolean; goal: string; notes: string; shared: Shared[]; talk?: boolean; gender?: 'f' | 'm' };

export type Approval = { id: string; text: string; via: 'sign' | 'tap' | 'type'; question: string | null; at: number; usedAt: number | null };
export type Line =
  | { kind: 'fixed'; id: FixedId }
  | { kind: 'plan'; text: string }
  | { kind: 'approved'; approvalId: string };

export const FIXED = {
  open: (p: Plan) => p.talk ? `Hi, this is a call from ${p.name}. ${p.sayDeaf ? `${p.name.split(' ')[0]} is Deaf and is talking to you in sign language. ` : ''}I'm an AI assistant. I'll speak the words and transcribe this call. ${p.goal}` : `Hi, I'm calling for ${p.name}${p.sayDeaf ? ', who is Deaf' : ''}. ${p.goal} I'm an AI assistant. ${p.name.split(' ')[0]} will answer your questions ${p.sayDeaf ? 'in sign language' : 'through me'}, so there may be short pauses. I'm transcribing this call.`,
  inbound: (p: Plan) => `Hi, you've reached ${p.name}. ${p.sayDeaf ? `${p.name.split(' ')[0]} is Deaf and answers in sign language. ` : ''}I'm an AI assistant. I'll speak the replies and transcribe this call. Go ahead.`,
  checking: (p: Plan) => `One moment, I'm checking with ${p.name.split(' ')[0]}.`,
  waiting: () => 'Still here. Thanks for waiting.',
  repeat: () => 'Sorry, could you say that again?',
  followup: (p: Plan) => `${p.name.split(' ')[0]} can't answer right now, so we'll follow up. Thank you. Goodbye.`,
  persist: () => "This is a real request, and it'll only take a minute. Can we continue?",
  refused: () => 'I understand. Thank you. Goodbye.',
  bye: () => 'Thank you for your help. Goodbye.',
} satisfies Record<string, (p: Plan) => string>;
export type FixedId = keyof typeof FIXED;

export class Refused extends Error {}

export class Gate {
  readonly approvals = new Map<string, Approval>();
  plan: Plan;
  constructor(plan: Plan) { this.plan = plan; }

  /** Only a caller action may reach this. The text is exactly what the caller saw. */
  approve(text: string, via: Approval['via'], question: string | null): Approval {
    const clean = text.trim();
    if (!clean) throw new Refused('empty');
    const a: Approval = { id: randomUUID(), text: clean, via, question, at: Date.now(), usedAt: null };
    this.approvals.set(a.id, a);
    return a;
  }

  /** Returns the exact words to speak, or throws. */
  allow(line: Line): string {
    if (line.kind === 'fixed') return FIXED[line.id](this.plan);
    if (line.kind === 'approved') {
      const a = this.approvals.get(line.approvalId);
      if (!a) throw new Refused('no such approval');
      if (a.usedAt) throw new Refused('approval already used');
      a.usedAt = Date.now();
      return a.text;
    }
    const text = line.text.trim();
    if (!text) throw new Refused('empty');
    if (COMMITS.test(text)) throw new Refused('agrees to something');
    const item = privateItem(text);
    const allowed = this.plan.shared;
    if (item && !allowed.some(s => s.label.toLowerCase() === item)) throw new Refused(`private: ${item}`);
    // The leading word lets a name at the start count as known.
    const known = facts(`x ${this.plan.goal} ${this.plan.notes} ${this.plan.name} ${allowed.map(s => s.value).join(' ')}`);
    for (const f of facts(text)) if (!known.has(f)) throw new Refused(`not in the plan: ${f}`);
    return text;
  }
}
