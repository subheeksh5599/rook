import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Call, type Out } from '../server/call.ts';
import { byHand, LANGUAGES } from '../server/phrases.ts';

const es = (t: string, p: Plan) => byHand('es', t, p), fr = (t: string, p: Plan) => byHand('fr', t, p), agree = LANGUAGES.es!.agree;
import type { Plan } from '../server/gate.ts';
import { changed, clock, LANGS, natural, Tongue } from '../server/tongue.ts';
import { plan } from './plan.ts';

const wait = (ms = 30) => new Promise(r => setTimeout(r, ms));
const PAIRS: [string, string][] = [['Tenemos el martes a las 3 de la tarde le viene bien', 'We have Tuesday at 3 in the afternoon. Is it good for you?'], ['Sí, el martes a las 3 de la tarde me viene bien.', 'Yes, Tuesday 3 PM works for me.'], ['No puedo ir el lunes.', "I can't do Monday."]];
const good = async (t: string, from: string) => (from === 'en' ? PAIRS.find(p => p[1] === t)?.[0] : PAIRS.find(p => p[0] === t)?.[1]) ?? t;
function setup(translate: (t: string, from: string, to: string) => Promise<string> = good) {
  const caller: Out[] = [], clinic: Out[] = [];
  const c = new Call(plan, { voice: { prepare: () => assert.fail('English audio was made'), get: () => undefined }, ask: null, emit: (to, m) => (to === 'caller' ? caller : clinic).push(m), withMenu: false, tongue: new Tongue('es', translate) });
  c.start(); c.pickUp(); return { c, caller, clinic, voices: () => clinic.filter(m => m.type === 'voice').map(m => String(m.text)) };
}

test('a whole question in Spanish: she reads English, they hear Spanish', async () => {
  const { c, caller, voices } = setup(); await wait(); assert.match(voices()[0]!, /inteligencia artificial.*de parte de Maya Lee.*traduzco/);
  c.typed(PAIRS[0]![0]); await wait(); const q = caller.findLast(m => m.type === 'question')!; assert.equal(q.short, 'Tuesday 3 PM. OK?');
  const said = caller.findLast(m => m.type === 'said' && m.who === 'clinic')!; assert.equal(said.theirs, PAIRS[0]![0]);
  c.choose('Yes, Tuesday 3 PM works for me.', 'tap', String(q.id)); await wait(); assert.equal(voices().at(-1), PAIRS[1]![0]); c.dispose();
});
test('a translation that changes the day is shown to her and not spoken until she agrees', async () => {
  const { c, caller, voices } = setup(async (t, from) => (from === 'en' ? 'Sí, el lunes.' : 'Yes, Monday.')); await wait(); const n = voices().length;
  c.choose('Yes, Tuesday works.', 'type', null); await wait(); const d = caller.findLast(m => m.type === 'draft')!; assert.match(String(d.warning), /Tuesday.*Monday/); assert.equal(voices().length, n);
  c.confirm(String(d.id)); await wait(); assert.equal(voices().length, n + 1); c.dispose();
});
test('if translation is down, nothing is spoken and she is told', async () => {
  const { c, caller, voices } = setup(async () => { throw new Error('down'); }); await wait();
  c.choose('I can do that.', 'type', null); await wait(); assert.equal(voices().length, 0); assert.ok(caller.some(m => m.type === 'error')); c.dispose();
});
test('a day the translation got wrong is flagged', async () => { assert.match((await new Tongue('es', async () => 'We have Monday at 3 PM.').in('Tenemos el martes a las 3')).unsure!, /Tuesday, not Monday/); });
test('lost numbers and a lost "not" are caught, and the same time said another way is not', () => {
  assert.equal(changed('Yes, Tuesday 3 PM works for me.', 'Yes, Tuesday at three in the afternoon works for me.'), null); assert.equal(changed('It is at 3 PM.', 'It is at 15:00.'), null);
  assert.ok(changed('I am not allergic.', 'I am allergic.')); assert.ok(changed('It costs 25.', 'It costs 52.')); assert.equal(clock('at 10:30 in the morning'), 'at 10:30 AM');
});
test('every language says it is an AI and that the call is transcribed and translated', async () => {
  for (const l of LANGS) for (const talk of [true, false]) for (const id of ['open', 'inbound'] as const) { const s = await new Tongue(l, async t => t).fixed(id, { ...plan, talk }); assert.match(s, /inteligencia artificial|intelligence artificielle/); assert.match(s, /[Tt]ranscribo y traduzco|transcris et traduis/); assert.ok(s.includes('Maya')); }
});
test('with a dentist Rook says usted, with Mum it says tú, and she is never made a man', () => {
  const office = { ...plan, gender: 'f' as const }, mum = { ...office, talk: true };
  assert.equal(es('Yes, please book that for me.', office), 'Sí, resérvela, por favor.'); assert.equal(es('Yes, please book that for me.', mum), 'Sí, resérvala, por favor.');
  assert.equal(es('Thank you for your help. Goodbye.', office), 'Gracias por su ayuda. Adiós.'); assert.equal(es('Sorry, I am busy on Sunday.', mum), 'Lo siento, estoy ocupada el domingo.');
  assert.equal(es('Sorry, I am busy on Sunday.', plan), 'Lo siento, el domingo no puedo.'); assert.equal(agree('Estoy muy cansado y soy alérgico. Estoy trabajando.', 'f'), 'Estoy muy cansada y soy alérgica. Estoy trabajando.'); assert.equal(agree('Estoy cansado.', undefined), 'Estoy cansado.');
});
test('times are said the way people say them', () => {
  assert.equal(es('Yes, Tuesday 3 PM works for me.', plan), 'Sí, el martes a las 3 de la tarde me viene bien.'); assert.equal(es('Wednesday 1 PM works.', plan), 'El miércoles a la 1 de la tarde me viene bien.');
  assert.equal(es('Yes, Friday 10:30 AM works for me.', plan), 'Sí, el viernes a las 10:30 de la mañana me viene bien.'); assert.equal(es("I can't come on Monday.", plan), 'El lunes no puedo.'); assert.equal(es('Yes, June 4 works for me.', plan), null);
});
test('a line nobody wrote by hand is still translated politely, without the greeting', async () => {
  const asked: string[] = [], t = new Tongue('es', async (s, from) => { asked.push(s); return from === 'es' ? 'Dear Sir or Madam, can you send me an email?' : 'Estimado señor o señora, ¿puede enviarme un correo?'; }); t.plan = plan;
  const s = await t.out('Can you send me an email?'); assert.equal(s.text, '¿Puede enviarme un correo?'); assert.equal(s.back, 'Can you send me an email?'); assert.match(asked[0]!, /^Dear Sir or Madam/); assert.match(asked[1]!, /^Estimado señor o señora/);
});
test('a casual word in a polite call is pointed out before it is spoken', async () => {
  const t = new Tongue('es', async (_s, from) => (from === 'es' ? 'Dear Sir or Madam, can you call me?' : 'Estimado señor o señora, ¿me puedes llamar?')); t.plan = plan; assert.match((await t.out('Can you call me?')).warning!, /casual/);
  const m = new Tongue('es', async (_s, from) => (from === 'es' ? 'Can you call me?' : '¿Me puedes llamar?')); m.plan = { ...plan, talk: true }; assert.equal((await m.out('Can you call me?')).warning, null);
});
test('French is polite with a dentist, casual with Mum, and says times the French way', () => {
  const office = { ...plan, gender: 'f' as const }, mum = { ...office, talk: true };
  assert.equal(fr('Yes, Tuesday 3 PM works for me.', office), 'Oui, mardi à 15 h me convient.'); assert.equal(fr('Yes, Friday 10:30 AM works for me.', office), 'Oui, vendredi à 10 h 30 me convient.'); assert.equal(fr("I can't come on Monday.", office), 'Je ne peux pas lundi.');
  assert.equal(fr('Thank you for your help. Goodbye.', office), 'Merci pour votre aide. Au revoir.'); assert.equal(fr('Thank you for your help. Goodbye.', mum), 'Merci pour ton aide. Au revoir.'); assert.equal(fr('Sorry, I am busy on Sunday.', mum), 'Désolée, je suis occupée dimanche.');
  assert.equal(LANGUAGES.fr!.agree('Je suis fatigué et je ne suis pas prêt.', 'f'), 'Je suis fatiguée et je ne suis pas prête.');
});
test('what Maya signs on the try page has hand-written Spanish and French, however IRIS words it', () => {
  for (const t of ['No, I will not share that.', "No, I won't share that.", 'No, I won’t share that.']) { assert.equal(byHand('es', t, plan), 'No, prefiero no compartir eso.'); assert.ok(byHand('fr', t, plan)); }
  for (const t of ['I need to move my dentist appointment to next week, in the afternoon.', 'I need to move my dentist appointment next week to the afternoon.', 'I need to move my dentist appointment to next week, any afternoon.']) for (const l of ['es', 'fr']) { assert.ok(byHand(l, t, plan)); assert.match(byHand(l, t, plan, true)!, l === 'es' ? /cita con el dentista/ : /dentiste/); }
});
test('stiff questions reach Maya in everyday English', () => {
  assert.equal(natural('We have Tuesday at 3 PM. Is it good for you?'), 'We have Tuesday at 3 PM. Does that work for you?'); assert.equal(natural('A space opened up on Monday at 10 AM. Do you want it?'), 'A space opened up on Monday at 10 AM. Would you like it?'); assert.equal(natural('Is it good for your mother?'), 'Is it good for your mother?');
});
test('a part of the day that is lost in translation is noticed', () => {
  assert.match(changed('Move it to next week, in the afternoon.', 'Move it to next week.')!, /Afternoon/); assert.equal(changed('I can come on Tuesday afternoon.', 'I can come on Tuesday evening.'), null); assert.equal(changed('Tuesday at 3 in the afternoon', 'Tuesday at 3 PM'), null);
});
