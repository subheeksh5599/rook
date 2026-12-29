// Lets the other person speak their own language. The caller's side stays in ASL and English.
import { facts } from './facts.ts';
import { agree, byHand } from './spanish.ts';
import type { FixedId, Plan } from './gate.ts';

export type Translate = (text: string, from: string, to: string) => Promise<string>;
/** What they will hear, what that means in English, and a warning if a detail changed on the way. */
export type Said = { text: string; back: string; warning: string | null };
type Fixed = Record<FixedId, (p: Plan, goal: string) => string>;
const first = (p: Plan) => p.name.split(' ')[0]!;

// Written by hand, because translating "I'm calling for Maya" came back as "I'm calling Maya".
const FIXED: Record<string, Fixed> = {
  es: {
    open: (p, goal) => p.talk ? `Hola, le llamo de parte de ${p.name}. ${p.sayDeaf ? `${first(p)} es una persona sorda y se comunica en lengua de señas. ` : ''}Soy un asistente de inteligencia artificial. Digo sus palabras en voz alta, y transcribo y traduzco esta llamada. ${goal}`
      : `Hola, llamo de parte de ${p.name}${p.sayDeaf ? ', que es una persona sorda' : ''}. ${goal} Soy un asistente de inteligencia artificial. ${first(p)} contestará a sus preguntas ${p.sayDeaf ? 'en lengua de señas' : 'a través de mí'}, así que puede haber pausas cortas. Transcribo y traduzco esta llamada.`,
    inbound: p => `Hola, este es el teléfono de ${p.name}. ${p.sayDeaf ? `${first(p)} es una persona sorda y contesta en lengua de señas. ` : ''}Soy un asistente de inteligencia artificial. Digo sus respuestas en voz alta, y transcribo y traduzco esta llamada. Adelante.`,
    checking: p => `Un momento, lo consulto con ${first(p)}.`, waiting: () => 'Sigo aquí. Gracias por esperar.', repeat: () => 'Perdón, ¿puede repetirlo?',
    followup: p => `${first(p)} no puede contestar ahora mismo, así que volveremos a llamar. Gracias. Adiós.`, persist: () => 'Es una petición real y solo llevará un minuto. ¿Podemos continuar?',
    refused: () => 'Lo entiendo. Gracias. Adiós.', bye: () => 'Gracias por su ayuda. Adiós.',
  },
  fr: {
    open: (p, goal) => p.talk ? `Bonjour, j'appelle de la part de ${p.name}. ${p.sayDeaf ? `${first(p)} est une personne sourde et s'exprime en langue des signes. ` : ''}Je suis un assistant d'intelligence artificielle. Je dis ses paroles à voix haute, et je transcris et traduis cet appel. ${goal}`
      : `Bonjour, j'appelle de la part de ${p.name}${p.sayDeaf ? ', qui est une personne sourde' : ''}. ${goal} Je suis un assistant d'intelligence artificielle. ${first(p)} répondra à vos questions ${p.sayDeaf ? 'en langue des signes' : 'par mon intermédiaire'}, il peut donc y avoir de courtes pauses. Je transcris et traduis cet appel.`,
    inbound: p => `Bonjour, vous êtes bien chez ${p.name}. ${p.sayDeaf ? `${first(p)} est une personne sourde et répond en langue des signes. ` : ''}Je suis un assistant d'intelligence artificielle. Je dis ses réponses à voix haute, et je transcris et traduis cet appel. Je vous écoute.`,
    checking: p => `Un instant, je demande à ${first(p)}.`, waiting: () => 'Je suis toujours là. Merci de patienter.', repeat: () => 'Pardon, pouvez-vous répéter ?',
    followup: p => `${first(p)} ne peut pas répondre maintenant, nous vous recontacterons. Merci. Au revoir.`, persist: () => 'C’est une vraie demande, et cela ne prendra qu’une minute. Pouvons-nous continuer ?',
    refused: () => 'Je comprends. Merci. Au revoir.', bye: () => 'Merci pour votre aide. Au revoir.',
  },
};
export const LANGS = Object.keys(FIXED) as [string, ...string[]];

const DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1);
/** "3 in the afternoon" and "15:00" both become "3 PM", so the same time always reads the same way. */
export const clock = (s: string) => s
  .replace(/\b(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|\d{1,2}(?::\d\d)?)(?: o'clock)? (?:in the (morning|afternoon|evening)|at night)\b/gi, (_m, n: string, part?: string) => `${n} ${part?.toLowerCase() === 'morning' ? 'AM' : 'PM'}`)
  .replace(/\b(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)(?= [AP]M\b)/gi, w => String(['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'].indexOf(w.toLowerCase()) + 1))
  .replace(/\b(1[3-9]|2[0-3]):(\d\d)\b/g, (_m, h: string, m: string) => `${Number(h) - 12}${m === '00' ? '' : `:${m}`} PM`);
const hard = (s: string) => new Set([...facts(clock(s))].filter(f => /^\d|day$|^(am|pm|january|february|march|april|may|june|july|august|september|october|november|december|tomorrow|today|tonight)$/.test(f)));
const NOT = /\b(not|no|never|nothing|none|without|neither|nor)\b|n[’']t\b/i;

/** A detail that is in one English sentence and not the other. */
export function changed(before: string, after: string): string | null {
  const a = hard(before), b = hard(after), lost = [...a].filter(f => !b.has(f)), added = [...b].filter(f => !a.has(f));
  const show = (x: string[]) => x.map(f => (/^[ap]m$/.test(f) ? f.toUpperCase() : cap(f))).join(' ');
  if (lost.length || added.length) return lost.length ? `“${show(lost)}” may be lost${added.length ? `, and may come out as “${show(added)}”` : ''} in translation.` : `The translation may add “${show(added)}”.`;
  return NOT.test(before) !== NOT.test(after) ? 'The translation may change what you are saying no to.' : null;
}

export class Tongue {
  readonly lang: string; plan: Plan | null = null; private translate: Translate; private outs = new Map<string, Promise<Said>>(); private left = 300;
  constructor(lang: string, translate: Translate) { this.lang = lang; this.translate = translate; }
  private async go(text: string, from: string, to: string) { if (this.left-- <= 0) throw new Error('too many translations in one call'); return (await this.translate(text, from, to)).trim(); }

  /** The translator has no setting for polite speech, but a formal greeting makes it use "usted". The greeting is cut off again. */
  private async polite(text: string): Promise<string> {
    const parts = text.match(/[^.?!]+[.?!]*["”»]?\s*/g) ?? [text];
    return (await Promise.all(parts.map(async s => {
      if (!/\b(you|your|please)\b/i.test(s)) return this.go(s.trim(), 'en', this.lang);
      const m = (await this.go(`Dear Sir or Madam, ${s.trim()}`, 'en', this.lang)).match(/^Estimad[oa]s? señor(?:es)? (?:o|y) señoras?[,:]\s*(.+)$/is);
      return m ? m[1]!.replace(/^([¿¡]?)(\p{L})/u, (_x, q: string, l: string) => q + l.toUpperCase()) : this.go(s.trim(), 'en', this.lang);
    }))).join(' ');
  }

  /** English to their language, then back again to see whether anything changed. Made ahead of time where possible. */
  out(text: string): Promise<Said> {
    const plan = this.lang === 'es' ? this.plan : null, key = `${plan?.talk ?? ''}|${plan?.gender ?? ''}|${text}`; let p = this.outs.get(key);
    if (!p) { p = (async () => { const t = (plan && byHand(text, plan)) ?? agree(await (plan && !plan.talk ? this.polite(text) : this.go(text, 'en', this.lang)), plan?.gender), back = await this.go(t, this.lang, 'en'); if (!t) throw new Error('empty translation'); return { text: t, back: clock(back), warning: changed(text, back) }; })(); p.catch(() => this.outs.delete(key)); this.outs.set(key, p); }
    return p;
  }
  async fixed(id: FixedId, plan: Plan): Promise<string> { return FIXED[this.lang]![id](plan, id === 'open' ? (await this.out(plan.goal)).text : ''); }

  /** Their language to English. The days they named are checked against the calendar names for that language. */
  async in(text: string): Promise<{ text: string; unsure: string | null }> {
    const en = clock(await this.go(text, this.lang, 'en')), low = text.toLowerCase();
    const said = DAYS.filter((_d, i) => new RegExp(`(?<!\\p{L})${new Intl.DateTimeFormat(this.lang, { weekday: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(2024, 0, 1 + i))).toLowerCase()}(?!\\p{L})`, 'u').test(low));
    const got = DAYS.filter(d => facts(en).has(d)), odd = said.filter(d => !got.includes(d));
    return { text: en, unsure: odd.length ? `${odd.map(cap).join(' and ')}${got.length ? `, not ${got.map(cap).join(' and ')}` : ''}` : null };
  }
}
