// Rook's own lines and the usual replies, written by hand in each language.
// Machine translation mixed up formal and casual, made every speaker male, and turned "calling for Maya" into "calling Maya".
import type { FixedId, Plan } from './gate.ts';

type When = { day: string; hour: number | null; min: string; part: string | null };
type Ctx = { tu: boolean; g: 'f' | 'm' | undefined; first: string };
type Reply = 'share' | 'verify' | 'other' | 'no' | 'later' | 'book' | 'fine' | 'disagree' | 'question' | 'again' | 'daytime' | 'cost' | 'insurance' | 'thanks' | 'thanksbye' | 'hello' | 'good' | 'work' | 'love' | 'lovesoon';
type Language = {
  days: Record<string, string>; when: (w: When, day: string) => string;
  works: (yes: boolean, w: string) => string; come: (yes: boolean, will: boolean, w: string) => string; cannot: (start: '' | 'no' | 'sorry', w: string, c: Ctx) => string; busy: (sorry: boolean, w: string, c: Ctx) => string;
  reply: (c: Ctx) => Record<Reply, string>; name: (n: string) => string; move: (evening: boolean, by: string | null) => string; says: (first: string, words: string) => string;
  /** A greeting that makes the translator polite, or casual. It is always cut off again. */
  polite: { greet: string; cut: RegExp }; casual: RegExp; agree: (s: string, g: 'f' | 'm' | undefined) => string;
  fixed: Record<FixedId, (p: Plan, goal: string) => string>;
};
const first = (p: Plan) => p.name.split(' ')[0]!;
const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1);

const es: Language = {
  days: { monday: 'el lunes', tuesday: 'el martes', wednesday: 'el miércoles', thursday: 'el jueves', friday: 'el viernes', saturday: 'el sábado', sunday: 'el domingo', today: 'hoy', tomorrow: 'mañana' },
  when: ({ hour: h, min, part }, d) => part ? `${d} por la ${{ morning: 'mañana', afternoon: 'tarde', evening: 'noche' }[part]}` : h === null ? d
    : `${d} ${h % 12 === 1 ? 'a la' : 'a las'} ${h % 12 || 12}${min} ${h === 12 ? 'del mediodía' : h < 1 ? 'de la noche' : h < 12 ? 'de la mañana' : h < 19 ? 'de la tarde' : 'de la noche'}`,
  works: (yes, w) => cap(`${yes ? 'sí, ' : ''}${w} me viene bien.`), come: (yes, will, w) => cap(`${yes ? 'sí, ' : ''}${will ? 'voy a' : 'puedo'} ir ${w}.`),
  cannot: (s, w) => cap(`${{ '': '', no: 'no, ', sorry: 'lo siento, ' }[s]}${w} no puedo.`), busy: (sorry, w, { g }) => cap(`${sorry ? 'lo siento, ' : ''}${g ? `estoy ocupad${g === 'f' ? 'a' : 'o'} ${w}` : `${w} no puedo`}.`),
  reply: ({ tu, g }) => ({
    share: 'No, prefiero no compartir eso.', verify: `No, prefiero no compartir eso. ¿${tu ? 'Puedes' : 'Puede'} verificar mi identidad de otra manera?`, other: `No, eso no me viene bien. ¿${tu ? 'Tienes' : 'Tiene'} otra hora?`, no: 'No, eso no me viene bien.', later: `¿${tu ? 'Tienes' : 'Tiene'} una cita más tarde?`,
    book: `Sí, ${tu ? 'resérvala' : 'resérvela'}, por favor.`, fine: 'Sí, está bien.', disagree: 'No, no estoy de acuerdo con eso.', question: `¿${tu ? 'Puedes' : 'Puede'} repetir la pregunta, por favor?`, again: `Perdón, ¿${tu ? 'puedes' : 'puede'} repetirlo, por favor?`, daytime: `Perdón, ¿${tu ? 'puedes' : 'puede'} repetir el día y la hora, por favor?`,
    cost: '¿Cuánto cuesta la cita?', insurance: 'Mi seguro sigue siendo el mismo.', thanks: `Gracias por ${tu ? 'tu' : 'su'} ayuda.`, thanksbye: `Gracias por ${tu ? 'tu' : 'su'} ayuda. Adiós.`, hello: 'Hola, mamá. Quería saludarte.', good: tu ? 'Estoy bien. ¿Y tú, cómo estás?' : 'Estoy bien. ¿Cómo está usted?',
    work: g ? `Estoy muy ocupad${g === 'f' ? 'a' : 'o'} con el trabajo esta semana.` : 'Esta semana tengo mucho trabajo.', love: 'Te quiero.', lovesoon: 'Te quiero. Nos vemos pronto.',
  }),
  name: n => `El nombre es ${n}.`, says: (f, w) => `${f} dice: «${w}»`,
  move: (ev, by) => by ? `Quiere cambiar su cita con el dentista para la semana que viene, cualquier ${ev ? 'noche' : 'tarde'}.` : `Por favor, cambie mi cita con el dentista para la semana que viene, cualquier ${ev ? 'noche' : 'tarde'}.`,
  polite: { greet: 'Estimado señor o señora, ', cut: /^Estimad[oa]s? señor(?:es)? (?:o|y) señoras?[,:]\s*/i },
  casual: /(?<!\p{L})(tú|tu|tus|te|ti|contigo|tuy[oa]s?|puedes|podrías|podrás|quieres|querrías|tienes|tendrás|sabes|estás|eres|vas|has|dices|dime|dile|haces|necesitas|prefieres|crees|recomiendas|llamas|cierras|abres|oyes|aceptas|espera|envíame|mándame|dame|avísame|llámame|llamaras?|llamarás)(?!\p{L})/iu,
  agree: (s, g) => g !== 'f' ? s : s.replace(/(?<!\p{L})(estoy|soy|quedo)( muy| tan| un poco| bastante)? (\p{L}{3,}[aei]d|cansad|content|list|segur|enferm|sord|sol|nuev|alérgic)o(?!\p{L})/giu, '$1$2 $3a'),
  fixed: {
    open: (p, goal) => { const who = `${p.name}${p.sayDeaf ? ', una persona sorda' : ''}`; return p.talk ? `Hola, soy un asistente de inteligencia artificial y hablo por ${who}. Transcribo y traduzco la llamada. ${goal}` : `Hola, soy un asistente de inteligencia artificial. Llamo de parte de ${who}. ${goal} Transcribo y traduzco la llamada, y puede haber pausas.`; },
    inbound: p => `Hola, soy el asistente de inteligencia artificial de ${p.name}${p.sayDeaf ? ', una persona sorda' : ''}. Transcribo y traduzco la llamada. Adelante.`,
    checking: p => `Un momento, lo consulto con ${first(p)}.`, waiting: () => 'Sigo aquí. Gracias por esperar.', repeat: p => (p.talk ? 'Perdón, ¿puedes repetirlo?' : 'Perdón, ¿puede repetirlo?'),
    followup: p => `${first(p)} no puede contestar ahora mismo, así que volveremos a llamar. Gracias. Adiós.`, persist: () => 'Es una petición real y solo llevará un minuto. ¿Podemos continuar?',
    refused: () => 'Lo entiendo. Gracias. Adiós.', bye: p => `Gracias por ${p.talk ? 'tu' : 'su'} ayuda. Adiós.`,
  },
};

const de = (n: string) => (/^[aeiouàâéèêëîïôöûü]/i.test(n) ? `d'${n}` : `de ${n}`);
const fr: Language = {
  days: { monday: 'lundi', tuesday: 'mardi', wednesday: 'mercredi', thursday: 'jeudi', friday: 'vendredi', saturday: 'samedi', sunday: 'dimanche', today: 'aujourd’hui', tomorrow: 'demain' },
  when: ({ day, hour: h, min, part }, d) => part ? (day === 'today' ? { morning: 'ce matin', afternoon: 'cet après-midi', evening: 'ce soir' }[part]! : `${d} ${{ morning: 'matin', afternoon: 'après-midi', evening: 'soir' }[part]}`) : h === null ? d : `${d} à ${h === 12 && !min ? 'midi' : `${h} h${min ? ` ${min.slice(1)}` : ''}`}`,
  works: (yes, w) => cap(`${yes ? 'oui, ' : ''}${w} me convient.`), come: (yes, will, w) => cap(`${yes ? 'oui, ' : ''}${will ? 'je viendrai' : 'je peux venir'} ${w}.`),
  cannot: (s, w, { g }) => cap(`${s === 'no' ? 'non, ' : s === 'sorry' ? `${g ? `désolé${g === 'f' ? 'e' : ''}` : 'pardon'}, ` : ''}je ne peux pas ${w}.`), busy: (sorry, w, { g }) => cap(`${sorry ? `${g ? `désolé${g === 'f' ? 'e' : ''}` : 'pardon'}, ` : ''}${g ? `je suis occupé${g === 'f' ? 'e' : ''} ${w}` : `je ne peux pas ${w}`}.`),
  reply: ({ tu, g }) => { const can = tu ? 'peux-tu' : 'pouvez-vous', have = tu ? 'As-tu' : 'Avez-vous', please = tu ? 's’il te plaît' : 's’il vous plaît'; return {
    share: 'Non, je préfère ne pas donner cette information.', verify: `Non, je préfère ne pas donner cette information. ${cap(can)} vérifier mon identité autrement ?`, other: `Non, cela ne me convient pas. ${have} un autre horaire ?`, no: 'Non, cela ne me convient pas.', later: `${have} un rendez-vous plus tard ?`,
    book: `Oui, ${tu ? 'réserve-le' : 'réservez-le'}, ${please}.`, fine: 'Oui, c’est d’accord.', disagree: 'Non, je ne suis pas d’accord avec cela.', question: `${cap(can)} répéter la question, ${please} ?`, again: `Pardon, ${can} répéter, ${please} ?`, daytime: `Pardon, ${can} répéter le jour et l’heure, ${please} ?`,
    cost: 'Combien coûte le rendez-vous ?', insurance: 'Mon assurance est toujours la même.', thanks: `Merci pour ${tu ? 'ton' : 'votre'} aide.`, thanksbye: `Merci pour ${tu ? 'ton' : 'votre'} aide. Au revoir.`, hello: 'Coucou maman, je voulais te dire bonjour.', good: tu ? 'Je vais bien. Et toi, comment vas-tu ?' : 'Je vais bien. Et vous, comment allez-vous ?',
    work: g ? `Je suis très occupé${g === 'f' ? 'e' : ''} par le travail cette semaine.` : 'J’ai beaucoup de travail cette semaine.', love: 'Je t’aime.', lovesoon: 'Je t’aime. À bientôt.',
  }; },
  name: n => `C’est au nom ${de(n)}.`, says: (f, w) => `${f} dit : « ${w} »`,
  move: (ev, by) => by ? `${by} souhaite déplacer son rendez-vous chez le dentiste à la semaine prochaine, n’importe quel ${ev ? 'soir' : 'après-midi'}.` : `Pouvez-vous déplacer mon rendez-vous chez le dentiste à la semaine prochaine, n’importe quel ${ev ? 'soir' : 'après-midi'}, s’il vous plaît ?`,
  polite: { greet: 'Madame, Monsieur, ', cut: /^(?:ch[eè]re? )?(?:madame|monsieur)(?: ou (?:ch[eè]re? )?(?:madame|monsieur))?,\s*(?:(?:ch[eè]re? )?(?:madame|monsieur),\s*)?/i },
  casual: /(?<!\p{L})(?:(?:tu|toi|te|ton|ta|tes)(?!\p{L})|t['’])/iu,
  agree: (s, g) => g !== 'f' ? s : s.replace(/(?<!\p{L})((?:je|j['’]|n['’]en|ne|en) ?(?:n['’]en )?suis(?: pas)?(?: très| trop| vraiment| un peu| encore)?) (\p{L}+é|prêt|sûr|content|sourd|seul|certain)(?!\p{L})/giu, '$1 $2e'),
  fixed: {
    open: (p, goal) => { const who = `${de(p.name)}${p.sayDeaf ? ', une personne sourde' : ''}`; return p.talk ? `Bonjour, je suis un assistant d’intelligence artificielle et je parle au nom ${who}. Je transcris et traduis l’appel. ${goal}` : `Bonjour, je suis un assistant d’intelligence artificielle. J’appelle de la part ${who}. ${goal} Je transcris et traduis l’appel, et il peut y avoir des pauses.`; },
    inbound: p => `Bonjour, je suis l’assistant d’intelligence artificielle ${de(p.name)}${p.sayDeaf ? ', une personne sourde' : ''}. Je transcris et traduis l’appel. ${p.talk ? 'Je t’écoute' : 'Je vous écoute'}.`,
    checking: p => `Un instant, je demande à ${first(p)}.`, waiting: () => 'Je suis toujours là. Merci de patienter.', repeat: p => (p.talk ? 'Pardon, peux-tu répéter ?' : 'Pardon, pouvez-vous répéter ?'),
    followup: p => `${first(p)} ne peut pas répondre maintenant, nous rappellerons. Merci. Au revoir.`, persist: () => 'C’est une vraie demande, et cela ne prendra qu’une minute. Pouvons-nous continuer ?',
    refused: () => 'Je comprends. Merci. Au revoir.', bye: p => `Merci pour ${p.talk ? 'ton' : 'votre'} aide. Au revoir.`,
  },
};
export const LANGUAGES: Record<string, Language> = { es, fr };

const plain = (s: string) => s.toLowerCase().replace(/[’]/g, "'").replace(/\bcan ?not\b|\bcan't\b/g, 'cannot').replace(/\bdon't\b/g, 'do not').replace(/\bwon't\b/g, 'will not').replace(/\bdoesn't\b/g, 'does not').replace(/\bi'm\b/g, 'i am').replace(/\bi'll\b/g, 'i will').replace(/\bi'd\b/g, 'i would').replace(/\b(that|how)'s\b/g, '$1 is').replace(/(?<!\d):|:(?!\d)/g, ' ').replace(/[^\p{L}\p{N}': ]/gu, ' ').replace(/\s+/g, ' ').trim();
const WHEN = `(${Object.keys(es.days).join('|')})(?: (?:at )?(\\d{1,2})(?::(\\d\\d))? (am|pm)| (?:in the )?(morning|afternoon|evening))?`;
const SHARE = 'no (?:i would rather not|i do not want to|i will not) share that';
const REPLIES: [RegExp, Reply][] = [
  [new RegExp(`^${SHARE} is there another way to verify me$`), 'verify'], [new RegExp(`^${SHARE}$`), 'share'], [/^no that does not work do you have another time$/, 'other'], [/^no that does not work(?: for me)?$/, 'no'], [/^do you have (?:a later appointment|anything later)$/, 'later'],
  [/^yes please book (?:that|it)(?: for me)?$/, 'book'], [/^yes that is fine$/, 'fine'], [/^no i do not agree to that$/, 'disagree'], [/^(?:please repeat the question|(?:can|could) you repeat the question(?: please)?)$/, 'question'], [/^sorry could you say that again please$/, 'again'], [/^sorry could you repeat the day and time please$/, 'daytime'],
  [/^how much (?:will|does) the appointment cost$/, 'cost'], [/^my insurance is still the same$/, 'insurance'], [/^(?:thank you|thanks)(?: so much| very much)? for your help$/, 'thanks'], [/^(?:thank you|thanks)(?: so much| very much)? for your help (?:goodbye|bye)$/, 'thanksbye'],
  [/^hi mum i wanted to say hello$/, 'hello'], [/^i am (?:fine|good|well) how are you$/, 'good'], [/^i am very busy at work this week$/, 'work'], [/^i love you$/, 'love'], [/^i love you see you soon$/, 'lovesoon'],
];

/** The hand-written line, or null if there is none. */
export function byHand(lang: string, text: string, p: Plan, about = false): string | null {
  const L = LANGUAGES[lang]!, t = plain(text), c: Ctx = { tu: Boolean(p.talk), g: p.gender, first: first(p) };
  const at = (re: string) => { const m = t.match(new RegExp(`^${re.replace('WHEN', WHEN)}$`)); if (!m) return null; const [day, h, min, half, part] = m.slice(-5) as (string | undefined)[]; return L.when({ day: day!, hour: h ? Number(h) % 12 + (half === 'pm' ? 12 : 0) : null, min: min && min !== '00' ? `:${min}` : '', part: part ?? null }, L.days[day!]!); };
  const yes = /^yes /.test(t), start = /^no /.test(t) ? 'no' : /^sorry /.test(t) ? 'sorry' : ''; let w: string | null;
  if ((w = at('(?:yes )?WHEN works(?: for me)?'))) return L.works(yes, w);
  if ((w = at('(?:yes )?i (?:can|will) (?:come|go|do it|make it|be there)(?: on)? WHEN'))) return L.come(yes, /^(yes )?i will /.test(t), w);
  if ((w = at('(?:no |sorry )?i cannot (?:come|go|do it|do|make it|make)(?: on)? WHEN'))) return L.cannot(start, w, c);
  if ((w = at('(?:sorry )?i am busy(?: on)? WHEN'))) return L.busy(start === 'sorry', w, c);
  const name = text.match(/^The name is (.+)\.$/); if (name) return L.name(name[1]!);
  const move = t.match(/^(?:please|i need to|i have to|i want to|i would like to) (?:move|change|reschedule) (?:my|our|the) dentist appointment (?:to |for )?next week(?: to| in| for| on)? (?:any|the|an) (afternoon|evening)(?: is fine| works)?$/) ?? t.match(/^\S+ would like to move (?:a|the|her|his|their) dentist appointment to next week any (afternoon|evening)$/);
  if (move) return L.move(move[1] === 'evening', /^(?:please|i) /.test(t) && !about ? null : c.first);
  const r = REPLIES.find(([re]) => re.test(t)); return r ? L.reply(c)[r[1]] : null;
}
