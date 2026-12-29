// Maya's usual replies, written by hand. Machine translation mixed up formal and casual, and made every speaker male.
import type { Plan } from './gate.ts';

const DAY: Record<string, string> = { monday: 'el lunes', tuesday: 'el martes', wednesday: 'el miércoles', thursday: 'el jueves', friday: 'el viernes', saturday: 'el sábado', sunday: 'el domingo', today: 'hoy', tomorrow: 'mañana' };
const PART: Record<string, string> = { morning: 'por la mañana', afternoon: 'por la tarde', evening: 'por la noche' };
const WHEN = `(${Object.keys(DAY).join('|')})(?: (?:at )?(\\d{1,2})(?::(\\d\\d))? (am|pm)| (?:in the )?(morning|afternoon|evening))?`;

function when(day: string, h?: string, m?: string, half?: string, part?: string): string {
  const d = DAY[day]!; if (part) return `${d} ${PART[part]}`; if (!h) return d;
  const n = Number(h), rest = half === 'am' ? (n === 12 ? 'de la noche' : 'de la mañana') : n === 12 ? 'del mediodía' : n < 7 ? 'de la tarde' : 'de la noche';
  return `${d} ${n === 1 ? 'a la' : 'a las'} ${n}${m && m !== '00' ? `:${m}` : ''} ${rest}`;
}
const plain = (s: string) => s.toLowerCase().replace(/[’]/g, "'").replace(/\bcan ?not\b|\bcan't\b/g, 'cannot').replace(/\bdon't\b/g, 'do not').replace(/\bdoesn't\b/g, 'does not').replace(/\bi'm\b/g, 'i am').replace(/\bi'll\b/g, 'i will').replace(/\bi'd\b/g, 'i would').replace(/\b(that|how)'s\b/g, '$1 is').replace(/(?<!\d):|:(?!\d)/g, ' ').replace(/[^\p{L}\p{N}': ]/gu, ' ').replace(/\s+/g, ' ').trim();
const up = (s: string) => s[0]!.toUpperCase() + s.slice(1);

/** The hand-written Spanish for a line, or null if there is none. Friends get "tú", everyone else gets "usted". */
export function byHand(text: string, p: Plan): string | null {
  const t = plain(text), tu = Boolean(p.talk), say = (usted: string, amigo: string) => (tu ? amigo : usted);
  const busy = (rest: string, free: string) => (p.gender ? `estoy ocupad${p.gender === 'f' ? 'a' : 'o'}${rest}` : free);
  const at = (re: string) => { const m = t.match(new RegExp(`^${re.replace('WHEN', WHEN)}$`)); return m && when(...(m.slice(-5) as [string, string?, string?, string?, string?])); };
  let w: string | null;
  if ((w = at('(?:yes )?WHEN works(?: for me)?'))) return `${/^yes/.test(t) ? 'Sí, ' : ''}${/^yes/.test(t) ? w : up(w)} me viene bien.`;
  if ((w = at('(?:yes )?i (?:can|will) (?:come|go|do it|make it|be there)(?: on)? WHEN'))) { const go = / will /.test(t.replace(/^i/, ' i')) ? 'voy a' : 'puedo'; return `${/^yes/.test(t) ? `Sí, ${go}` : up(go)} ir ${w}.`; }
  if ((w = at('(?:no |sorry )?i cannot (?:come|go|do it|do|make it|make)(?: on)? WHEN'))) return `${/^no/.test(t) ? `No, ${w}` : /^sorry/.test(t) ? `Lo siento, ${w}` : up(w)} no puedo.`;
  if ((w = at('(?:sorry )?i am busy(?: on)? WHEN'))) { const s = busy(` ${w}`, `${w} no puedo`); return /^sorry/.test(t) ? `Lo siento, ${s}.` : `${up(s)}.`; }
  const share = 'no (?:i would rather not|i do not want to) share that';
  if (new RegExp(`^${share} is there another way to verify me$`).test(t)) return say('No, prefiero no compartir eso. ¿Puede verificar mi identidad de otra manera?', 'No, prefiero no compartir eso. ¿Puedes verificar mi identidad de otra manera?');
  const m = text.match(/^The name is (.+)\.$/); if (m) return `El nombre es ${m[1]}.`;
  const move = t.match(/^(the message from (\S+) is )?please move my dentist appointment (?:to )?next week any (afternoon|evening)(?: is fine| works)?$/);
  if (move) { const s = `Por favor, cambie mi cita con el dentista para la semana que viene, cualquier día ${PART[move[3]!]}.`; return move[1] ? `El mensaje de ${p.name.split(' ')[0]} es: «${s}»` : s; }
  const LINES: [RegExp, string][] = [
    [new RegExp(`^${share}$`), 'No, prefiero no compartir eso.'],
    [/^no that does not work do you have another time$/, say('No, eso no me viene bien. ¿Tiene otra hora?', 'No, eso no me viene bien. ¿Tienes otra hora?')],
    [/^no that does not work(?: for me)?$/, 'No, eso no me viene bien.'],
    [/^do you have (?:a later appointment|anything later)$/, say('¿Tiene una cita más tarde?', '¿Tienes una cita más tarde?')],
    [/^yes please book (?:that|it)(?: for me)?$/, say('Sí, resérvela, por favor.', 'Sí, resérvala, por favor.')],
    [/^yes that is fine$/, 'Sí, está bien.'], [/^no i do not agree to that$/, 'No, no estoy de acuerdo con eso.'],
    [/^(?:please repeat the question|(?:can|could) you repeat the question(?: please)?)$/, say('¿Puede repetir la pregunta, por favor?', '¿Puedes repetir la pregunta, por favor?')],
    [/^sorry could you say that again please$/, say('Perdón, ¿puede repetirlo, por favor?', 'Perdón, ¿puedes repetirlo, por favor?')],
    [/^sorry could you repeat the day and time please$/, say('Perdón, ¿puede repetir el día y la hora, por favor?', 'Perdón, ¿puedes repetir el día y la hora, por favor?')],
    [/^how much (?:will|does) the appointment cost$/, '¿Cuánto cuesta la cita?'],
    [/^my insurance is still the same$/, 'Mi seguro sigue siendo el mismo.'],
    [/^(?:thank you|thanks)(?: so much| very much)? for your help(?: (?:goodbye|bye))?$/, `Gracias por ${say('su', 'tu')} ayuda.${/bye$/.test(t) ? ' Adiós.' : ''}`],
    [/^hi mum i wanted to say hello$/, 'Hola, mamá. Quería saludarte.'],
    [/^i am (?:fine|good|well) how are you$/, say('Estoy bien. ¿Cómo está usted?', 'Estoy bien. ¿Y tú, cómo estás?')],
    [/^i am very busy at work this week$/, up(busy(' con el trabajo esta semana', 'esta semana tengo mucho trabajo')).replace('Estoy ocupad', 'Estoy muy ocupad') + '.'],
    [/^i love you(?: see you soon)?$/, `Te quiero.${/soon$/.test(t) ? ' Nos vemos pronto.' : ''}`],
  ];
  return LINES.find(([re]) => re.test(t))?.[1] ?? null;
}

/** "Estoy ocupado" becomes "Estoy ocupada" when the caller has said she is a woman. */
export const agree = (es: string, gender?: Plan['gender']) => gender !== 'f' ? es
  : es.replace(/\b(estoy|soy)( muy| tan| un poco| bastante)? (\p{L}{3,}[aei]d|cansad|content|list|segur|enferm|sord|sol|nuev|alérgic)o(?!\p{L})/giu, '$1$2 $3a');
