import assert from 'node:assert/strict';
import { test } from 'node:test';
import { brief, decide, menuKey, rules, sameRequest, smooth } from '../server/planner.ts';
import { mismatch } from '../server/facts.ts';
import { MENU } from '../server/call.ts';
import { plan } from './plan.ts';

const go = (t: string, ask: Parameters<typeof decide>[4] = null, p = plan) => decide(t, p, [`clinic: ${t}`], [], ask);
const never = async () => { throw new Error('down'); };

test('the menu key matches the request, in either word order', () => {
  assert.equal(menuKey(MENU, plan.goal), '1');
  assert.equal(menuKey('Press 4 for billing, press 7 for appointments.', plan.goal), '7');
  assert.equal(menuKey('For billing, press 2. For all other questions, press 9.', plan.goal), '9');
  assert.equal(menuKey('For billing, press 2.', plan.goal), null);
});
test('an offered time goes to the caller', async () => {
  const d = await go('We have Tuesday at 3:00 PM. Would that work?');
  assert.ok(d.action === 'ask'); assert.equal(d.short, 'Tuesday 3 PM. OK?'); assert.match(d.options[0]!, /Tuesday 3 PM/);
});
test('a time without a day is not read twice', async () => {
  const d = await go('Ten is full, but 10:30 AM just opened up. Would you like it?'); assert.ok(d.action === 'ask'); assert.equal(d.short, '10:30 AM. OK?');
});
test('a signed day or time that was never offered is flagged', () => {
  assert.equal(mismatch('Yes, Saturday afternoon works for me.', 'We have Tuesday at 3 PM.'), 'They said Tuesday. This says Saturday.');
  assert.equal(mismatch('Yes, 5 is good.', 'We have Tuesday at 3 PM.'), 'They said 3. This says 5.');
  assert.equal(mismatch('Yes, Tuesday afternoon is good for me.', 'We have Tuesday at 3 PM.'), null);
  assert.equal(mismatch('Do you have a later appointment?', 'We have Tuesday at 3 PM.'), null);
});
test('a private question goes to the caller, and the ready answer is no', async () => {
  const d = await go('Can I have her date of birth, please?');
  assert.ok(d.action === 'ask'); assert.equal(d.item, 'date of birth'); assert.match(d.options[0]!, /rather not/);
});
test('a price goes to the caller', async () => { assert.equal((await go('There is a $25 fee to move it.')).action, 'ask'); });
test('a confirmation number is copied from their words', async () => {
  const d = await go('Your confirmation number is 4719.'); assert.ok(d.action === 'finish'); assert.equal(d.confirmation, '4719');
});
test('numbers and times spoken as words are understood', async () => {
  const d = await go('That is booked. Your confirmation number is four seven one nine.'); assert.ok(d.action === 'finish'); assert.equal(d.confirmation, '4719');
  const e = await go('We have Tuesday at three Pm. Would that work?'); assert.ok(e.action === 'ask'); assert.equal(e.short, 'Tuesday 3 PM. OK?');
});
test('a greeting that carries an offer is not small talk', async () => {
  assert.equal((await go('Hi, how are you today')).action, 'wait'); assert.equal((await go('Hi, Monday at 10 AM just opened up. Would you like it?')).action, 'ask');
  assert.deepEqual(await go('Maple Street Dental, how can I help you?'), { action: 'answer', text: plan.goal });
});
test('hold and refusal are recognised', async () => {
  assert.equal((await go('Let me check the calendar.')).action, 'hold');
  assert.equal((await go("Sorry, we don't talk to AI assistants.")).action, 'refusing');
});
test('if the model fails, the caller is asked in the clinic\'s own words', async () => {
  const d = await go('Is it for the hygienist or the dentist?', never);
  assert.deepEqual(d, { action: 'ask', short: 'Is it for the hygienist or the dentist?', options: [] });
});
test('a model suggestion with an invented detail is dropped', async () => {
  const d = await go('Is it for the hygienist or the dentist?', async () => ({ action: 'ask', short: 'Hygienist or dentist?', options: ['The dentist, please.', 'The dentist, on Friday at 9.'] }));
  assert.deepEqual(d, { action: 'ask', short: 'Hygienist or dentist?', options: ['The dentist, please.'] });
});
test('a rewritten request that changes a detail is thrown away', async () => {
  const good = await brief('Move my dentist appointment to Tuesday', 'Maya Lee', async () => ({ goal: 'Maya Lee would like to move a dentist appointment to Tuesday.', questions: ['Morning or afternoon?', 'What is your date of birth?'] }));
  assert.equal(good.from, 'model'); assert.deepEqual(good.questions, ['Morning or afternoon?']);
  const bad = await brief('Move my dentist appointment to Tuesday', 'Maya Lee', async () => ({ goal: 'Maya Lee would like to move a dentist appointment to Thursday.', questions: [] }));
  assert.equal(bad.from, 'request'); assert.match(bad.goal, /Tuesday/);
});
test('a confirmation number is never mistaken for being put on hold', () => {
  const d = rules('Hold on, your confirmation number is 5206.', plan, []); assert.equal(d?.action, 'finish'); assert.equal((d as { confirmation: string }).confirmation, '5206');
});
test('"your confirmation number and the 4719" is still a confirmation, because French "est" and "et" sound the same', async () => {
  const d = await go("Perfect, it's reserved your confirmation number and the 4719"); assert.equal(d.action === 'finish' && d.confirmation, '4719'); assert.notEqual((await go('Can I have your confirmation number and the date?')).action, 'finish');
});
test('the menu is understood however its pauses are written down', () => {
  for (const p of [',', ';', '.', ':', ' -', '']) { const m = `Thank you for calling Maple Street Dental. This is a practice line for appointments${p === ' -' ? '' : p} press 1. For billing${p === ' -' ? '' : p} press 2.`; assert.equal(menuKey(m, plan.goal), '1', m); assert.equal(menuKey(m, 'Ask about billing'), '2', m); }
});
test('a rewritten request must keep every word that matters and add none', () => {
  const ask = 'I had to move my dentist appointment to next week in the afternoon.', ok = (g: string, r = ask) => sameRequest(r, g, 'Maya Lee');
  assert.ok(ok('Maya Lee would like to move a dentist appointment to next week in the afternoon.'));
  assert.ok(!ok('Maya Lee appreciates the assistance with rescheduling the appointment.')); assert.ok(!ok('Maya Lee would like to move an appointment to next week.')); assert.ok(!ok('Maya Lee urgently needs to move a dentist appointment to next week in the afternoon.'));
  assert.ok(!ok('Maya Lee would like to cancel the gym membership.', 'Please do not cancel my gym membership.'));
});
test('a signed request is put in natural order and keeps every detail', async () => {
  for (const s of ['next week in the afternoon', 'next week to the afternoon', 'to next week in the afternoon', 'to next week, in the afternoon']) assert.equal(smooth(`I need to move my dentist appointment ${s}.`), 'I need to move my dentist appointment to next week, in the afternoon.');
  assert.equal(smooth('Please move my dentist appointment next week to any afternoon.'), 'Please move my dentist appointment to next week, any afternoon.'); assert.equal(smooth('I need to move my dentist appointment next week.'), 'I need to move my dentist appointment to next week.');
  for (const s of ['I need to cancel my appointment next week.', 'Can you come next week in the afternoon?']) assert.equal(smooth(s), s);
  assert.match((await brief('I need to move my dentist appointment next week in the afternoon.', 'Maya Lee', null)).goal, /to next week, in the afternoon/);
});
