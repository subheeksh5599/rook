import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Call, type Out } from '../server/call.ts';
import { changed, clock, LANGS, Tongue } from '../server/tongue.ts';
import { plan } from './plan.ts';

const wait = (ms = 30) => new Promise(r => setTimeout(r, ms));
const PAIRS: [string, string][] = [['Tenemos el martes a las 3 de la tarde le viene bien', 'We have Tuesday at 3 in the afternoon. Is it good for you?'], ['Sí, el martes a las 3 de la tarde me va bien.', 'Yes, Tuesday 3 PM works for me.'], ['No puedo ir el lunes.', "I can't do Monday."]];
const good = async (t: string, from: string) => (from === 'en' ? PAIRS.find(p => p[1] === t)?.[0] : PAIRS.find(p => p[0] === t)?.[1]) ?? t;
function setup(translate: (t: string, from: string, to: string) => Promise<string> = good) {
  const caller: Out[] = [], clinic: Out[] = [];
  const c = new Call(plan, { voice: { prepare: () => assert.fail('English audio was made'), get: () => undefined }, ask: null, emit: (to, m) => (to === 'caller' ? caller : clinic).push(m), withMenu: false, tongue: new Tongue('es', translate) });
  c.start(); c.pickUp(); return { c, caller, clinic, voices: () => clinic.filter(m => m.type === 'voice').map(m => String(m.text)) };
}

test('a whole question in Spanish: she reads English, they hear Spanish', async () => {
  const { c, caller, voices } = setup(); await wait(); assert.match(voices()[0]!, /de parte de Maya Lee.*inteligencia artificial.*traduzco/);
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
