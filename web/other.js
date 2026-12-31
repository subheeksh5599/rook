// The person being called. Speak or type; Rook's voice plays here.
import { ClinicSide } from '/rook.js';
import { h, mascot } from '/ui.js';
import { hush, LANGS, speak, words } from '/langs.js';

export function other(root, { id, token, lines = null, title = null, canCallBack = true, lang = null, help = false }) {
  const side = new ClinicSide(id, token), S = { name: '', state: 'plan', lines: [], mic: null, level: 0, first: true, error: '' };
  // The page is in their own language.
  let W = words(lang);
  const player = new Audio(); const queue = []; let playing = false;
  const main = h('div', { class: 'main' }), status = h('p', { class: 'state' }), end = h('button', { class: 'b end', type: 'button', hidden: true, onclick: () => side.hangUp() }, W['Hang up']);
  root.classList.add('side', 'other'); root.replaceChildren(h('header', {}, status, end), main);
  const btn = (t, on, k = '') => h('button', { class: `b ${k}`, type: 'button', onclick: on }, t);
  // On the try page, the main buttons also show English in small letters.
  const hint = (t, en) => help && t !== en ? [t, h('span', { class: 'means' }, en)] : t;
  const quiet = on => { if (side.quiet !== on) { side.quiet = on; side.hold?.(on); draw(); } };
  const next = async () => { if (playing) return; const m = queue.shift(); if (!m) return quiet(false); playing = true; quiet(true); try { if (m.lang) await speak(m.text, m.lang); else { player.src = m.audio; await player.play(); await new Promise(r => { player.onended = player.onpause = player.onerror = r; }); } } catch { /* the words are on screen too */ } playing = false; setTimeout(next, 120); };
  const input = h('input', { maxLength: 400, 'aria-label': 'Say something', placeholder: W.type });
  async function mic() { S.error = ''; try { await side.listen(undefined, lang && LANGS[lang].speech); S.mic = true; } catch { S.mic = false; S.error = S.typed ? '' : W.none; } draw(); }
  // Once they have typed or tapped, they know how to answer without a microphone.
  const tell = t => { S.typed = true; if (S.error === W.none) S.error = ''; side.say(t); draw(); };
  const answer = () => { if (lang) speechSynthesis.speak(new SpeechSynthesisUtterance('')); else player.play().catch(() => {}); side.answer(); mic(); };
  function draw() {
    const s = S.state, live = ['live', 'your_turn', 'hold'].includes(s) && S.answered, over = ['done', 'refused', 'followup'].includes(s), had = document.activeElement === input;
    root.dataset.state = live ? 'live' : s; end.hidden = !live; status.textContent = title ?? W.Your;
    const sug = lines?.[S.back ? 'back' : 'first'];
    main.replaceChildren(...[S.error && h('p', { class: 'err' }, S.error),
      s === 'ringing' && [mascot(), h('h1', {}, W.ringing), btn(hint(W.Answer, 'Answer'), answer, 'go big'), lang && h('p', { class: 'fine' }, W.privacy)],
      (s === 'plan' || s === 'menu' || (s === 'hold' && !S.answered)) && [h('h1', {}, s === 'plan' ? W.soon : s === 'menu' ? 'Rook is in your phone menu' : 'Rook is on hold for you'), h('p', {}, s === 'plan' ? W.ready : 'You’ll be able to answer in a few seconds.')],
      s === 'incoming' && h('h1', {}, W.calling),
      over && h('h1', {}, W.ended), over && canCallBack && s !== 'refused' && btn(hint(W.back, 'Call them back'), () => { S.back = true; side.callBack(); }, 'go'),
      (live || over) && h('ol', { class: 'talk' }, S.lines.map(l => h('li', { class: l.who === 'rook' ? 'rook' : 'clinic' }, h('b', {}, l.who !== 'rook' ? W.You : l.kind === 'approved' && S.name ? S.name : 'Rook'), l.text))),
      live && h('div', { class: 'reply' }, h('p', { class: 'mic' }, h('i', { class: 'meter' }), S.mic ? (side.quiet ? W.rook : W.talk) : W.off), !S.mic && btn(W.on, () => { S.typed = false; mic(); }, 'small'),
        sug && h('div', { class: 'clips' }, h('p', { class: 'lab' }, W.tap), h('ul', {}, sug.map(l => { const [t, means] = [l].flat(); return h('li', {}, btn(means ? [t, h('span', { class: 'means' }, means)] : t, () => tell(t), 'chip')); }))),
        h('form', { class: 'type inline', onsubmit: e => { e.preventDefault(); const t = input.value.trim(); input.value = ''; if (t) tell(t); } }, input, h('button', { class: 'b' }, W.Say))),
    ].flat(9).filter(Boolean));
    if (had && main.contains(input)) input.focus(); const t = main.querySelector('.talk'); if (t) t.scrollTop = t.scrollHeight;
  }
  side.on('snapshot', m => { if (m.lang && !lang) { lang = m.lang; if (!help) { W = words(lang); end.textContent = W['Hang up']; input.placeholder = W.type; document.documentElement.lang = lang; } } S.name = m.callerName.split(' ')[0]; S.state = m.state; S.lines = m.transcript.filter(l => l.who === 'rook' || l.who === 'clinic'); S.answered ||= ['live', 'your_turn'].includes(m.state); draw(); })
    .on('state', m => { if (m.state === 'live') S.answered = true; if (['done', 'refused', 'followup'].includes(m.state)) { S.answered = false; if (S.error === W.none) S.error = ''; } S.state = m.state; draw(); })
    .on('said', m => { if (m.who === 'clinic') { S.lines.push(m); draw(); } }).on('corrected', m => { const l = S.lines.findLast(l => l.text === m.from); if (l) { l.text = m.text; draw(); } })
    .on('voice', m => { S.lines.push({ who: 'rook', text: m.text, kind: m.kind }); queue.push(m); next(); draw(); }).on('voice.stop', () => { queue.length = 0; player.pause(); hush(); })
    .on('deaf', () => { S.mic = false; if (!S.typed) S.error = W.none; draw(); })
    .on('level', m => { const e = main.querySelector('.meter'); if (e) e.style.setProperty('--l', side.quiet ? 0 : Math.min(1, m.level * 9).toFixed(2)); });
  draw(); return { side, leave: () => side.end() };
}
