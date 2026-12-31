// Lets the other person speak their own language. The caller's side stays in ASL and English.
import { facts } from './facts.ts';
import { byHand, LANGUAGES } from './phrases.ts';
import type { FixedId, Plan } from './gate.ts';

export type Translate = (text: string, from: string, to: string) => Promise<string>;
/** What they will hear, what that means in English, and a warning if a detail changed on the way. */
export type Said = { text: string; back: string; warning: string | null };
export const LANGS = Object.keys(LANGUAGES) as [string, ...string[]];

const DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1);
/** "3 in the afternoon" and "15:00" both become "3 PM", so the same time always reads the same way. */
export const clock = (s: string) => s
  .replace(/\b(\d{1,2}(?::\d\d)?) ?([ap])\.?m\b\.?(?=(\s+[a-z])?)/gi, (_m, n: string, h: string, more?: string) => `${n} ${h.toUpperCase()}M${_m.endsWith('.') && !more ? '.' : ''}`)
  .replace(/\b(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|\d{1,2}(?::\d\d)?)(?: o'clock)? (?:in the (morning|afternoon|evening)|at night)\b/gi, (_m, n: string, part?: string) => `${n} ${part?.toLowerCase() === 'morning' ? 'AM' : 'PM'}`)
  .replace(/\b(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)(?= [AP]M\b)/gi, w => String(['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'].indexOf(w.toLowerCase()) + 1))
  .replace(/\b(1[3-9]|2[0-3]):(\d\d)\b/g, (_m, h: string, m: string) => `${Number(h) - 12}${m === '00' ? '' : `:${m}`} PM`);
/** The translator is clear but stiff. These are the same questions, the way people ask them. */
export const natural = (s: string) => s
  .replace(/\b(?:is|does|would|will) (?:it|that|this)(?: be)? (?:good|well|okay|ok|fine|right|convenient|suitable|suit|come (?:well|good)|work(?: well| out)?)(?: (?:for|with|to))? you\?/gi, m => (/^[A-Z]/.test(m) ? 'D' : 'd') + 'oes that work for you?')
  .replace(/\bdo you want (it|that|this)\?/gi, (m, w: string) => `${/^[A-Z]/.test(m) ? 'W' : 'w'}ould you like ${w.toLowerCase()}?`);
const hard = (s: string) => new Set([...facts(clock(s))].filter(f => /^\d|day$|^(am|pm|january|february|march|april|may|june|july|august|september|october|november|december|tomorrow|today|tonight)$/.test(f)));
const NOT = /\b(not|no|never|nothing|none|without|neither|nor)\b|n[’']t\b/i;

/** A detail that is in one English sentence and not the other. */
export function changed(before: string, after: string): string | null {
  const a = hard(before), b = hard(after), lost = [...a].filter(f => !b.has(f)), added = [...b].filter(f => !a.has(f));
  const show = (x: string[]) => x.map(f => (/^[ap]m$/.test(f) ? f.toUpperCase() : cap(f))).join(' ');
  if (lost.length || added.length) return lost.length ? `“${show(lost)}” may be lost${added.length ? `, and may come out as “${show(added)}”` : ''} in translation.` : `The translation may add “${show(added)}”.`;
  // "Tarde" is both afternoon and evening, so only a part of the day that is gone altogether counts.
  const part = before.match(/\b(morning|afternoon|evening)\b/i)?.[0]; if (part && !/\b(morning|noon|afternoon|evening|night|tonight|[ap]\.?m)\b/i.test(clock(after))) return `“${cap(part.toLowerCase())}” may be lost in translation.`;
  return NOT.test(before) !== NOT.test(after) ? 'The translation may change what you are saying no to.' : null;
}

export class Tongue {
  readonly lang: string; plan: Plan | null = null; private translate: Translate; private outs = new Map<string, Promise<Said>>(); private left = 300;
  constructor(lang: string, translate: Translate) { this.lang = lang; this.translate = translate; }
  private async go(text: string, from: string, to: string) { if (this.left-- <= 0) throw new Error('too many translations in one call'); return (await this.translate(text, from, to)).trim(); }

  /** The translator has no setting for polite speech, but a formal greeting makes it polite. Each sentence goes alone, because the effect wears off, and the greeting is cut off again. */
  private async polite(text: string): Promise<string> {
    const { cut } = LANGUAGES[this.lang]!.polite, parts = (text.match(/[^.?!]+[.?!]*["”»]?\s*/g) ?? [text]).map(s => s.trim()).filter(Boolean);
    return (await Promise.all(parts.map(async s => {
      const t = await this.go(`Dear Sir or Madam, ${s}`, 'en', this.lang);
      return cut.test(t) ? t.replace(cut, '').replace(/^([¿¡«]?\s?)(\p{L})/u, (_m, q: string, l: string) => q + l.toUpperCase()) : this.go(s, 'en', this.lang);
    }))).join(' ');
  }
  /** Back to English. In a polite call, the greeting tells the translator that "usted" is "you", not "he" or "it". */
  private async back(t: string, polite: boolean): Promise<string> {
    if (!polite) return this.go(t, this.lang, 'en');
    const b = await this.go(LANGUAGES[this.lang]!.polite.greet + t, this.lang, 'en'), cut = b.replace(/^(?:dear )?(?:sir|madame?|ma'am)(?:,? (?:or |and )?(?:dear )?(?:sir|madame?))?[,:]\s*/i, '');
    return cut === b ? this.go(t, this.lang, 'en') : cut[0]!.toUpperCase() + cut.slice(1);
  }
  private async make(text: string, p: Plan | null): Promise<string> {
    const L = LANGUAGES[this.lang]!, quoted = text.match(/^The message from (\S+) is: “(.+)”$/s);
    // "Maya wants to move her appointment" is shorter to hear than quoting her request.
    const about = p && quoted && /dentist/i.test(quoted[2]!) && byHand(this.lang, quoted[2]!, p, true); if (about) return about;
    if (p && quoted) return L.says(quoted[1]!, await this.make(quoted[2]!, p));
    const hand = p && byHand(this.lang, text, p); if (hand) return hand;
    return L.agree(p && !p.talk ? await this.polite(text) : await this.go(text, 'en', this.lang), p?.gender);
  }

  /** English to their language, then back again to see whether anything changed. Made ahead of time where possible. */
  out(text: string): Promise<Said> {
    const p = this.plan, formal = Boolean(p && !p.talk), key = `${p?.talk ?? ''}|${p?.gender ?? ''}|${text}`; let made = this.outs.get(key);
    if (!made) {
      made = (async () => {
        const t = await this.make(text, p); if (!t) throw new Error('empty translation'); const back = clock(await this.back(t, formal));
        return { text: t, back, warning: changed(text, back) ?? (formal && LANGUAGES[this.lang]!.casual.test(t) ? 'This may sound too casual for this call.' : null) };
      })(); made.catch(() => this.outs.delete(key)); this.outs.set(key, made);
    }
    return made;
  }
  async fixed(id: FixedId, plan: Plan): Promise<string> { return LANGUAGES[this.lang]!.fixed[id](plan, id === 'open' ? (await this.out(plan.goal)).text : ''); }

  /** Their language to English. The days they named are checked against the calendar names for that language. */
  async in(text: string): Promise<{ text: string; unsure: string | null }> {
    const en = natural(clock(await this.go(text, this.lang, 'en'))).replace(/\b\d(?: \d){2,}\b/g, n => n.replace(/ /g, '')), // "4 7 1 9" is one number
       low = text.toLowerCase();
    const said = DAYS.filter((_d, i) => new RegExp(`(?<!\\p{L})${new Intl.DateTimeFormat(this.lang, { weekday: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(2024, 0, 1 + i))).toLowerCase()}(?!\\p{L})`, 'u').test(low));
    const got = DAYS.filter(d => facts(en).has(d)), odd = said.filter(d => !got.includes(d));
    return { text: en, unsure: odd.length ? `${odd.map(cap).join(' and ')}${got.length ? `, not ${got.map(cap).join(' and ')}` : ''}` : null };
  }
}
