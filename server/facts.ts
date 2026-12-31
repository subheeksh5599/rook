// Finds the details in a sentence that must never be wrong or made up.
const DAYS = 'monday|tuesday|wednesday|thursday|friday|saturday|sunday|today|tomorrow|tonight';
const MONTHS = 'january|february|march|april|may|june|july|august|september|october|november|december';
const NUMBERS: Record<string, string> = { one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9', ten: '10', eleven: '11', twelve: '12', fifteen: '15', twenty: '20', thirty: '30', forty: '40', fifty: '50', noon: '12', midnight: '0' };
const NOT_NAMES = new Set(['I', 'AI', 'ASL', 'OK', 'AM', 'PM', 'She', 'He', 'They', 'Rook', 'Deaf', 'Thank', 'Thanks']);

/** "four seven one nine" becomes "4719". Only runs of digits and hours before AM or PM change. */
const HOURS = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
export const joinDigits = (t: string) => t
  .replace(/\b(?:(?:zero|oh|one|two|three|four|five|six|seven|eight|nine)\b[ ,-]*){2,}/gi, m => m.match(/[a-z]+/gi)!.map(w => (/^(zero|oh)$/i.test(w) ? '0' : NUMBERS[w.toLowerCase()]!)).join('') + (/ $/.test(m) ? ' ' : ''))
  .replace(new RegExp(`\\b(${HOURS.join('|')})(?= ?[ap]\\.?m\\b)`, 'gi'), w => String(HOURS.indexOf(w.toLowerCase()) + 1));

export function facts(raw: string): Set<string> {
  const text = joinDigits(raw);
  const out = new Set<string>();
  const lower = text.toLowerCase().replace(/\b([ap])\.m\b\.?/g, '$1m');
  for (const m of lower.matchAll(new RegExp(`\\b(${DAYS})s?\\b`, 'g'))) out.add(m[1]!);
  for (const m of lower.matchAll(new RegExp(`\\b(${MONTHS})\\b`, 'g'))) {
    if (m[1] === 'may' && !/\bmay\s+\d|\bin may\b/.test(lower)) continue;
    out.add(m[1]!);
  }
  for (const m of lower.matchAll(/\d+(?:[.,:]\d+)*/g)) out.add(m[0].replace(/,/g, '').replace(/:00$/, ''));
  for (const m of lower.matchAll(/\b[a-z]+\b/g)) if (NUMBERS[m[0]] && !(m[0] === 'one' && !/\b(at|to|by|is) one\b/.test(lower))) out.add(NUMBERS[m[0]]!);
  if (/\d\s*am\b/.test(lower)) out.add('am');
  if (/\d\s*pm\b/.test(lower)) out.add('pm');
  // A capitalised word that does not start a sentence is treated as a name.
  for (const m of text.matchAll(/(?<![.!?]\s)(?<!^)\b([A-Z][a-z]{2,})\b/g)) {
    const word = m[1]!;
    if (!NOT_NAMES.has(word) && !new RegExp(`^(${DAYS}|${MONTHS})$`, 'i').test(word)) out.add(word.toLowerCase());
  }
  return out;
}

/** Days or times in a signed answer that the other side never offered. A misread sign often shows up here. */
export function mismatch(answer: string, offered: string): string | null {
  const day = new RegExp(`^(${DAYS})$`), a = facts(answer), o = facts(offered);
  const said = [...a].filter(f => day.test(f)), had = [...o].filter(f => day.test(f));
  const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1);
  if (said.length && had.length && said.some(d => !had.includes(d))) return `They said ${had.map(cap).join(' and ')}. This says ${said.map(cap).join(' and ')}.`;
  const num = (s: Set<string>) => [...s].filter(f => /^\d/.test(f)), extra = num(a).filter(n => !num(o).includes(n));
  if (extra.length && num(o).length) return `They said ${num(o).join(' and ')}. This says ${extra.join(' and ')}.`;
  return null;
}

/** Two readings of the same sentence that cannot both be right, such as 3 PM and 3 AM. */
export function conflict(a: string, b: string): string | null {
  const x = facts(a), y = facts(b), only = (p: Set<string>, q: Set<string>) => [...p].filter(f => !q.has(f) && /^(\d|am$|pm$|[a-z]+day$)/.test(f));
  const left = only(x, y), right = only(y, x);
  const show = (s: string[]) => s.map(f => (/^[ap]m$/.test(f) ? f.toUpperCase() : f[0]!.toUpperCase() + f.slice(1))).join(' ');
  return left.length && right.length ? `${show(left)} or ${show(right)}` : null;
}

/** Days, dates, times and other numbers. Morning counts as AM, afternoon and evening as PM. */
export function details(s: string): Set<string> {
  const t = s.replace(/\b(good|nice|great|lovely|wonderful) (morning|afternoon|evening|day|night)\b/gi, '');
  const out = new Set([...facts(t)].filter(f => /^\d/.test(f) || new RegExp(`^(${DAYS}|${MONTHS}|am|pm)$`).test(f)));
  if (/\bmorning\b/i.test(t)) out.add('am'); if (/\b(afternoon|evening)\b/i.test(t)) out.add('pm'); if (/\bnext week\b/i.test(t)) out.add('next week');
  return out;
}

export const COMMITS = /\b(yes|yeah|yep|sure|okay|ok|agreed?|accept|confirm(ed)?|perfect|sounds good|that works|works for|book it|go ahead|will take|i'll take|we'll take|she'll take|please book|please cancel|please charge)\b/i;

const PRIVATE: [string, RegExp][] = [
  ['date of birth', /\b(date of birth|birth ?date|birthday|d\.?o\.?b|(when|what year) (were|was) (you|she|he|they) born|how old)\b/i],
  ['payment details', /\b(credit card|debit card|card number|cvc|cvv|security code|payment details|bank account|routing number|sort code)\b/i],
  ['identity number', /\b(social security|ssn|passport|driver'?s licen[cs]e|national insurance|id number)\b/i],
  ['insurance number', /\b(member (id|number)|policy number|insurance (id|number)|group number)\b/i],
  ['address', /\b(home address|your address|her address|his address|street address|zip ?code|post ?code|where (do|does) (you|she|he|they) live)\b/i],
  ['phone number', /\b((your|her|his|best|contact|call ?back|cell|mobile) (phone )?number)\b/i],
  ['email', /\be-?mail( address)?\b/i],
  ['medical details', /\b(symptoms?|diagnos\w+|medications?|allerg\w+|medical history|pregnan\w+|reason for (the|your|her|his) visit)\b/i],
];
/** Names the private thing being asked for or shared, if any. */
export const privateItem = (text: string) => PRIVATE.find(([, re]) => re.test(text))?.[0];
