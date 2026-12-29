import assert from 'node:assert/strict';
import { test } from 'node:test';
import { facts, privateItem } from '../server/facts.ts';
import { Gate, Refused, type Plan } from '../server/gate.ts';
import { plan } from './plan.ts';

const gate = (p: Partial<Plan> = {}) => new Gate({ ...plan, ...p });
const refuses = (g: Gate, text: string, why: RegExp) => assert.throws(() => g.allow({ kind: 'plan', text }), (e: unknown) => e instanceof Refused && why.test(e.message), text);

test('the assistant cannot agree to anything by itself', () => {
  for (const t of ['Yes, please.', 'Okay, book it.', 'That works for Maya.', 'Sounds good.', "She'll take it.", 'Go ahead and charge it.']) refuses(gate(), t, /agrees/);
});
test('the assistant cannot invent a day, time, number or name', () => {
  for (const t of ['Is Tuesday free?', 'Any time after 3?', 'The number is 4719.', 'The appointment is with Doctor Patel.', 'Maybe at three?']) refuses(gate(), t, /not in the plan/);
});
test('details already in the plan can be spoken', () => {
  assert.equal(gate().allow({ kind: 'plan', text: 'Any afternoon next week, but not Wednesday.' }), 'Any afternoon next week, but not Wednesday.');
  assert.equal(gate().allow({ kind: 'plan', text: 'The name is Maya Lee.' }), 'The name is Maya Lee.');
});
test('a private detail needs approval unless that exact item was allowed in the plan', () => {
  refuses(gate(), 'Her date of birth is in the file.', /private/);
  const g = gate({ shared: [{ label: 'date of birth', value: '4 March 1994' }] });
  assert.equal(g.allow({ kind: 'plan', text: 'The date of birth is 4 March 1994.' }), 'The date of birth is 4 March 1994.');
  refuses(g, 'The date of birth is 5 March 1994.', /not in the plan/);
  refuses(g, 'Her card number is on file.', /private/);
});
test('an approval speaks the exact words, once', () => {
  const g = gate(), a = g.approve(' Yes, Tuesday at 3 PM works for me. ', 'tap', 'Tuesday?');
  assert.equal(g.allow({ kind: 'approved', approvalId: a.id }), 'Yes, Tuesday at 3 PM works for me.');
  assert.throws(() => g.allow({ kind: 'approved', approvalId: a.id }), /already used/);
  assert.throws(() => g.allow({ kind: 'approved', approvalId: 'made-up' }), /no such approval/);
});
test('every opening line says it is an AI and that the call is transcribed', () => {
  for (const sayDeaf of [true, false]) for (const id of ['open', 'inbound'] as const) {
    const t = gate({ sayDeaf }).allow({ kind: 'fixed', id });
    assert.match(t, /AI assistant/); assert.match(t, /transcrib/); assert.equal(/\bDeaf\b|sign language/.test(t), sayDeaf);
  }
});
test('facts are read the same way in digits and words', () => {
  assert.deepEqual([...facts('We have Tuesday at 3:00 PM.')].sort(), ['3', 'pm', 'tuesday']);
  assert.deepEqual([...facts('tuesday at three')].sort(), ['3', 'tuesday']);
  assert.deepEqual([...facts('You may come in one moment.')], []);
});
test('private requests are recognised', () => {
  for (const [t, item] of [["Can I have her date of birth?", 'date of birth'], ["What's her DOB?", 'date of birth'], ['And a card number to hold it?', 'payment details'], ['What is the policy number?', 'insurance number'], ['What are her symptoms?', 'medical details']] as const) assert.equal(privateItem(t), item);
  assert.equal(privateItem('We have Tuesday at 3.'), undefined);
});
