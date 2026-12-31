// The caller's side: sign or type, check, approve, stop.
import { CallerSide } from '/rook.js';
import { clock, h, mascot, post } from '/ui.js';
import { LANGS } from '/langs.js';

const ITEMS = ['date of birth', 'phone number', 'address', 'email', 'insurance number'];
const LABEL = { menu: 'In the phone menu', hold: 'On hold', ringing: 'Calling', live: 'Connected', your_turn: 'Your turn', incoming: 'Incoming call', done: 'Call ended', refused: 'They would not continue', followup: 'Call ended' };
const load = async src => { const v = h('video', { muted: true, playsInline: true, src: URL.createObjectURL(await (await fetch(src)).blob()) }); await new Promise((r, j) => { v.oncanplaythrough = r; v.onerror = () => j(new Error('That clip did not load.')); v.load(); }); return v; };

export function caller(root, { sample = null, onCall = () => {} } = {}) {
  const S = { talk: sample?.talk ?? null, lang: sample?.lang ?? '', gender: sample?.gender ?? '', name: sample?.name ?? localStorage.getItem('rook-name') ?? '', goal: '', notes: '', sayDeaf: true, shared: [], questions: [], avatar: localStorage.getItem('rook-avatar') === '1', screen: 'start', state: 'plan', lines: [], question: null, draft: null, partial: '', busy: '', error: '', phone: false, number: '', code: '', ready: false, reading: false, signingText: '' };
  let side = null, call = null, camera = null, since = 0, tick = 0, stream = null, turnEnds = 0;
  const status = h('p', { class: 'state' }), time = h('span', { class: 'time' }), main = h('div', { class: 'main' }), end = h('button', { class: 'b end', type: 'button', onclick: () => side?.hangUp(), hidden: true }, 'Hang up');
  const alert = h('p', { class: 'sr', role: 'status' });
  root.classList.add('side', 'caller'); root.replaceChildren(h('header', {}, status, time, end), main, alert);

  const fail = e => { S.busy = ''; S.reading = false; S.error = e.message; draw(); if (S.screen !== 'call') main.querySelector('.err')?.scrollIntoView({ block: 'center' }); };
  const busy = (t, f) => async () => { if (S.busy) return; S.busy = t; S.error = ''; draw(); try { await f(); } catch (e) { return fail(e); } S.busy = ''; draw(); };
  const btn = (text, on, kind = '', more = {}) => h('button', { class: `b ${kind}`, type: 'button', onclick: on, disabled: Boolean(S.busy), ...more }, text);
  const field = (label, input) => h('label', { class: 'field' }, h('span', {}, label), input);

  // ---- signing ----
  async function cam() {
    if (!camera?.active) camera = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480, frameRate: 30, facingMode: 'user' } }).catch(() => { throw new Error('Rook could not open the camera. You can type instead.'); });
    return camera;
  }
  async function begin() { const c = await cam(); await side.startSigning(c.getVideoTracks()[0]); S.reading = 'camera'; S.partial = ''; }
  async function finish(clip = false) { S.reading = 'wait'; draw(); const text = await side.stopSigning(); S.reading = false; closeCam(); if (text === null && !clip) throw new Error('The connection dropped while you were signing. Please sign it again.'); return text; }
  const closeCam = () => { camera?.getTracks().forEach(t => t.stop()); camera = null; };
  /** Plays a signed clip to IRIS exactly as a camera would. */
  async function clip(name, again = true) {
    if (!await side.whenUp()) throw new Error('Signing is not connected. You can still type or tap.'); const gen = side.gen; let text;
    const v = await load(`/clips/${name}.mp4`), c = h('canvas', { width: 688, height: 512, class: 'preview' }), x = c.getContext('2d');
    x.drawImage(v, 0, 0, 688, 512); const id = setInterval(() => x.drawImage(v, 0, 0, 688, 512), 33);
    S.reading = 'clip'; S.partial = ''; S.canvas = c; draw();
    try { await side.startSigning(c.captureStream(30).getVideoTracks()[0]); await v.play(); await new Promise(r => { v.onended = r; }); text = await finish(true); } finally { clearInterval(id); S.reading = false; URL.revokeObjectURL(v.src); }
    if (text !== null && gen === side.gen) return text;
    if (again) { draw(); return clip(name, false); } // the connection dropped halfway, so it is signed again
    throw new Error('Signing is not connected. You can still type or tap.');
  }
  function signer(onText, names) {
    if (S.reading) {
      const view = S.reading === 'camera' ? h('video', { class: 'preview mirror', muted: true, autoplay: true, playsInline: true, srcObject: camera }) : S.canvas ?? h('div', { class: 'preview' });
      return h('div', { class: 'signer on' }, view, h('p', { class: 'partial' }, S.reading === 'wait' ? 'Reading…' : S.partial || (sample ? 'Maya is signing. IRIS is reading.' : 'Sign now.')),
        S.reading === 'camera' && btn('Done signing', () => finish().then(onText).then(draw).catch(fail), 'go'), sample && h('p', { class: 'fine' }, 'Signed by a computer-generated avatar'));
    }
    if (names) return h('div', { class: 'clips' }, h('p', { class: 'lab' }, 'Pick what Maya signs'), h('ul', {}, names.map(([n, text]) => h('li', {}, btn(text, () => { S.error = ''; clip(n).then(onText).then(draw).catch(fail); }, 'chip', { disabled: !S.ready || Boolean(S.busy) })))));
    return btn('Sign it', busy('Opening the camera…', begin), 'go big', { disabled: !S.ready || Boolean(S.busy) });
  }

  // ---- the call ----
  async function connect(ac) {
    loadFrom = Date.now(); const made = await post('/api/calls', { plan: { name: S.name.trim(), goal: 'Draft.', talk: S.talk, sayDeaf: S.sayDeaf }, menu: !S.talk && !S.lang, ...(S.lang && !S.phone ? { lang: S.lang } : {}), ...(S.phone ? { phone: { number: S.number, code: S.code } } : {}) });
    call = made; side = new CallerSide(made.id, made.callerToken); wire(); onCall({ ...made, talk: S.talk, name: S.name.trim(), phone: S.phone, lang: S.lang });
    side.openSession({ avatar: true, ac }).then(() => { S.ready = true; if (sample && S.screen === 'say' && !S.reading) return signRequest().then(gotRequest); }).catch(e => { S.noSigning = true; fail(new Error(`${e.message} You can still type.`)); }).finally(draw);
  }
  /** On the try page, Maya checks what was read and signs again if part of her request is missing, as a real caller would. */
  async function signRequest() {
    const missing = t => (sample.must ?? []).filter(w => !t.toLowerCase().includes(w)); let best = '';
    for (let i = 0; i < 3; i++) { const t = await clip(sample.request) ?? ''; if (t && (!best || missing(t).length < missing(best).length)) best = t; if (best && !missing(best).length) break; S.missed = true; draw(); await new Promise(r => setTimeout(r, 900)); }
    S.missed = false; return best;
  }
  async function gotRequest(text) {
    if (!text || text.length < 3) throw new Error('Rook could not read that. Please try again, or type it.');
    S.busy = 'Writing what Rook will say…'; draw();
    if (S.talk) { S.goal = text; S.questions = []; } else { const b = await post('/api/brief', { request: text, name: S.name.trim() }); S.goal = b.goal; S.questions = b.questions; }
    S.signed = text; S.busy = ''; S.error = ''; S.screen = 'plan'; sendPlan();
  }
  const sendPlan = () => side.send({ type: 'plan', plan: { name: S.name.trim(), goal: S.goal.trim(), notes: S.notes.trim(), talk: S.talk, sayDeaf: S.sayDeaf, ...(S.gender ? { gender: S.gender } : {}), shared: S.shared.filter(s => s.value.trim()) } });
  function wire() {
    side.on('snapshot', m => { S.state = m.state; S.question = m.question; S.draft = m.draft; S.lines = m.transcript; S.result = m.result; S.earlier = m.earlier; if (m.state !== 'plan') S.screen = 'call'; draw(); })
      .on('plan', m => { S.opening = m.opening; S.theirs = m.theirs ?? ''; S.back = m.back ?? ''; S.warning = m.warning ?? ''; if (S.screen === 'plan') { const p = main.querySelector('[data-opening]'); if (p) { p.textContent = m.opening; main.querySelector('[data-theirs]')?.replaceChildren(...translated()); } else draw(); } })
      .on('state', m => { const was = S.state; S.state = m.state; S.result = m.result; S.earlier = m.earlier; S.screen = 'call'; if (was !== m.state && ['incoming', 'ringing', 'done'].includes(m.state)) S.error = ''; if (was !== m.state && !['live', 'your_turn'].includes(was)) since = Date.now(); if (m.state === 'incoming' || (m.state === 'live' && was === 'ringing')) flash(); if (['done', 'refused', 'followup'].includes(m.state)) { S.question = null; S.draft = null; } draw(); })
      .on('said', m => { S.lines.push(m); S.hearing = ''; if (m.who === 'clinic') sign(m.text); draw(); })
      .on('corrected', m => { const l = S.lines.findLast(l => l.text === m.from); if (l) l.text = m.text; draw(); })
      .on('voice', m => { if (m.kind === 'approved') { S.error = ''; S.draft = null; } S.lines.push({ at: Date.now(), who: 'rook', text: m.text, theirs: m.theirs, kind: m.kind }); draw(); })
      .on('question', m => { S.error = ''; S.question = m; turnEnds = Date.now() + (m.leftMs ?? 45000); S.draft = null; alert.textContent = m.short; draw(); })
      .on('question.cleared', () => { S.question = null; draw(); })
      .on('draft', m => { S.error = ''; S.draft = m; draw(); }).on('draft.cleared', () => { S.draft = null; draw(); })
      .on('unreadable', () => { S.error = 'Rook could not read that. Try again, or pick or type an answer.'; draw(); })
      .on('signing.partial', m => { S.partial = m.text; const p = main.querySelector('.partial'); if (p) p.textContent = m.text; })
      .on('clinic.speech', m => { S.talking = m.on; draw(); })
      .on('avatar', m => { stream = m.stream; seen = false; box.classList.remove('seen'); view.srcObject = stream; view.play().catch(() => {}); draw(); })
      .on('progress', m => { S.step = m; if (S.screen === 'say') draw(); })
      .on('session', m => { S.ready = m.ready; S.again = !m.ready && m.again; if (m.ready) { if (S.error === GONE) S.error = ''; } else if (!m.again) S.error = GONE; draw(); })
      .on('link', m => { S.offline = !m.up; draw(); })
      .on('error', m => fail(new Error(m.message)));
  }
  // Their last words, signed by the avatar. The caller can switch this on or off at any moment of the call.
  const GONE = 'Signing is not connected. You can still type or tap.';
  const sign = text => { if (text) S.heard = text; if (S.avatar && S.heard && S.ready) side.tell({ type: 'slg.render', text: S.heard }); };
  // The avatar is drawn onto a canvas that starts as a still picture. Dark frames are skipped, so there is never an empty box.
  // The video itself stays put outside the part of the page that is redrawn, because moving it can blank it.
  const view = h('video', { class: 'behind', autoplay: true, muted: true, playsInline: true, 'aria-hidden': 'true', tabIndex: -1 }); root.append(view);
  const face = h('canvas', { class: 'avatar', width: 628, height: 512, role: 'img', 'aria-label': 'Avatar signing their words in ASL' }), fx = face.getContext('2d'), box = h('div', { class: 'stage' }, face, h('p', { class: 'soon' }, 'The signer is getting ready…'));
  const still = new Image(); still.onload = () => { if (!seen) { face.width = still.naturalWidth; face.height = still.naturalHeight; fx.drawImage(still, 0, 0); } }; still.src = '/signer.webp';
  let seen = false; const small = h('canvas', { width: 16, height: 12 }), sx = small.getContext('2d', { willReadFrequently: true });
  const bright = () => { if (!view.videoWidth || view.readyState < 2) return false; sx.drawImage(view, 0, 0, 16, 12); const d = sx.getImageData(0, 0, 16, 12).data; let n = 0; for (let i = 0; i < d.length; i += 4) n += d[i] + d[i + 1] + d[i + 2]; return n / (d.length / 4 * 3) > 40; };
  const paint = () => { if (S.avatar && stream && bright()) { if (face.width !== view.videoWidth || face.height !== view.videoHeight) { face.width = view.videoWidth; face.height = view.videoHeight; } fx.drawImage(view, 0, 0); if (!seen) { seen = true; box.classList.add('seen'); } } requestAnimationFrame(paint); }; requestAnimationFrame(paint);
  const showAs = on => { S.avatar = on; localStorage.setItem('rook-avatar', on ? '1' : '0'); draw(); if (on) sign(); };
  const chooser = () => h('div', { class: 'show-as', role: 'radiogroup', 'aria-label': 'Show their words as' }, h('span', { class: 'lab' }, 'Their words'), [[false, 'Text'], [true, 'Sign language']].map(([v, t]) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(S.avatar === v), onclick: () => showAs(v) }, t)));
  const flash = () => { navigator.vibrate?.([200, 100, 200]); root.classList.remove('flash'); void root.offsetWidth; root.classList.add('flash'); };

  const tongue = () => LANGS[S.lang]?.name;
  const translated = () => S.theirs ? [h('p', { class: 'lab' }, `In ${tongue()}`), h('p', { class: 'theirs', lang: S.lang }, S.theirs), h('p', { class: 'fine' }, `Your message, translated back: “${S.back}”`), S.warning && h('p', { class: 'warn' }, S.warning)].filter(Boolean) : [h('p', { class: S.warning ? 'warn' : 'fine' }, S.warning || `Translating to ${tongue()}…`)];

  // ---- screens ----
  const screens = {
    start: () => [
      h('h1', {}, 'Who are you calling?'),
      h('div', { class: 'pick', role: 'radiogroup', 'aria-label': 'Kind of call' }, [[true, 'Someone I know', 'Mum, a friend, your boss. You talk live in ASL.'], [false, 'An office or service', 'Rook handles the menu and the hold music first.']].map(([v, t, d]) =>
        h('button', { type: 'button', role: 'radio', 'aria-checked': String(S.talk === v), onclick: () => { S.talk = v; draw(); } }, h('b', {}, t), h('span', {}, d)))),
      S.canPhone && h('div', { class: 'pick', role: 'radiogroup', 'aria-label': 'How to reach them' }, [[true, 'Ring their phone', 'A normal phone call. They just pick up and talk.'], [false, 'Send a link', 'They answer in their browser.']].map(([v, t, d]) =>
        h('button', { type: 'button', role: 'radio', 'aria-checked': String(S.phone === v), onclick: () => { S.phone = v; draw(); } }, h('b', {}, t), h('span', {}, d)))),
      S.phone && field('Their phone number', h('input', { type: 'tel', value: S.number, maxLength: 24, autocomplete: 'off', placeholder: '+91 98765 43210', oninput: e => { S.number = e.target.value; need.textContent = ''; } })),
      S.phone && field('Passcode', h('input', { type: 'password', value: S.code, maxLength: 60, autocomplete: 'off', oninput: e => { S.code = e.target.value; need.textContent = ''; } })),
      !S.phone && field('They speak', h('select', { onchange: e => { S.lang = e.target.value; } }, [['', 'English'], ...Object.entries(LANGS).map(([k, l]) => [k, l.name])].map(([v, t]) => h('option', { value: v, selected: S.lang === v }, t)))),
      field('Your name', h('input', { value: S.name, maxLength: 60, autocomplete: 'name', oninput: e => { S.name = e.target.value; need.textContent = ''; } })),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: S.avatar, onchange: e => { S.avatar = e.target.checked; localStorage.setItem('rook-avatar', S.avatar ? '1' : '0'); } }), h('span', {}, 'Show their words in sign language, with an avatar. The text stays on screen, and you can switch during the call.')),
      go = btn('Next', next, 'go'),
      need = h('p', { class: 'need', role: 'alert' }),
    ],
    say: () => {
      const box = h('textarea', { rows: 3, maxLength: 300, value: S.typed ?? '', oninput: e => { S.typed = e.target.value; } });
      return [h('h1', {}, sample ? 'Maya signs what she needs' : S.talk ? 'What do you want to say first?' : 'What do you need?'),
        S.ready || S.noSigning ? null : h('div', { class: 'load', role: 'status' }, h('p', { class: 'wait' }, S.step?.step === 'waiting' ? (S.step.ahead ? `Waiting for a free signing line. You are number ${S.step.ahead}.` : 'Almost there. Sign-Speak is getting a signing line ready…') : S.step?.step === 'connecting' ? 'Connecting to Sign-Speak…' : 'Rook is getting ready…'), h('i', { class: 'bar-run' }), h('p', { class: 'fine' }, 'This usually takes 5 to 15 seconds. ', h('span', { class: 'secs' }))),
        S.missed && h('p', { class: 'wait', role: 'status' }, 'Rook missed part of that, so Maya is signing it again.'),
        (S.ready || S.reading) && !S.missed || S.reading ? signer(t => gotRequest(t), S.reading || !sample ? null : [[sample.request, sample.requestText]]) : null,
        !S.reading && !sample && h('form', { class: 'type', onsubmit: e => { e.preventDefault(); if (S.typed?.trim()) busy('Reading…', () => gotRequest(S.typed.trim()))(); } }, field('Or type it', box), h('button', { class: 'b', disabled: Boolean(S.busy) }, 'Use this'))];
    },
    plan: () => [
      h('h1', {}, 'Check this before Rook calls'),
      S.signed && h('p', { class: 'fine' }, `Rook understood: “${S.signed}”`),
      S.lang && !S.phone && field(`${tongue()} words change for women and men. Talk about me as`, h('select', { onchange: e => { S.gender = e.target.value; later(); } }, [['', 'I’d rather not say'], ['f', 'A woman'], ['m', 'A man']].map(([v, t]) => h('option', { value: v, selected: S.gender === v }, t)))),
      field(S.talk ? 'Your first words' : 'What Rook will ask for', h('textarea', { rows: 3, maxLength: 300, value: S.goal, oninput: e => { S.goal = e.target.value; later(); } })),
      h('div', { class: 'opening' }, h('p', { class: 'lab' }, 'They will hear'), h('p', { 'data-opening': true }, S.opening ?? ''), S.lang && !S.phone && h('div', { 'data-theirs': true }, translated())),
      !S.talk && field('Anything else Rook may tell them', h('input', { value: S.notes, maxLength: 500, placeholder: 'Not Wednesday', oninput: e => { S.notes = e.target.value; later(); } })),
      !S.talk && S.questions.length > 0 && h('div', { class: 'fine' }, h('p', {}, 'They may ask:'), h('ul', {}, S.questions.map(q => h('li', {}, q)))),
      !S.talk && h('fieldset', {}, h('legend', {}, 'Rook asks you before sharing anything private. Add something here only if it can be shared without asking.'),
        S.shared.map((s, i) => h('div', { class: 'share' }, h('select', { 'aria-label': 'What to share', onchange: e => { s.label = e.target.value; later(); } }, ITEMS.map(l => h('option', { selected: l === s.label }, l))), h('input', { 'aria-label': `Your ${s.label}`, value: s.value, maxLength: 120, oninput: e => { s.value = e.target.value; later(); } }), btn('Remove', () => { S.shared.splice(i, 1); later(); draw(); }, 'small'))),
        S.shared.length < 5 && btn('Add a detail', () => { S.shared.push({ label: ITEMS.find(l => !S.shared.some(s => s.label === l)) ?? ITEMS[0], value: '' }); draw(); }, 'small')),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: S.sayDeaf, onchange: e => { S.sayDeaf = e.target.checked; later(); } }), h('span', {}, 'Tell them I’m Deaf and signing. Rook always says it is an AI and that the call is transcribed.')),
      btn('Call now', () => { sendPlan(); side.start(); }, 'go big', { disabled: !S.goal.trim() || Boolean(S.busy) }),
    ],
    call: () => {
      const s = S.state, over = ['done', 'refused', 'followup'].includes(s);
      if (s === 'incoming') return [mascot(), h('h1', {}, `${S.talk ? 'They are' : 'They’re'} calling you back`), h('div', { class: 'row' }, btn('Answer', () => side.accept(), 'go big'), btn('Decline', () => side.decline(), 'end big'))];
      if (over) return [
        h('h1', {}, s === 'refused' ? 'They would not continue' : s === 'followup' ? 'They need an answer later' : S.result?.confirmation ? 'Done!' : 'Call ended'),
        S.result?.confirmation && h('p', { class: 'conf' }, h('span', {}, 'Confirmation number'), h('b', {}, S.result.confirmation)),
        S.result?.approved && h('p', {}, h('span', { class: 'lab' }, sample ? 'Maya approved: ' : 'You approved: '), `“${S.result.approved}”`), !S.result?.confirmation && S.result?.summary && h('p', {}, S.result.summary),
        S.earlier && S.earlier.confirmation !== S.result?.confirmation && h('div', { class: 'kept' }, h('p', { class: 'lab' }, 'From the first call'), h('p', { class: 'conf' }, h('span', {}, 'Confirmation number'), h('b', {}, S.earlier.confirmation)), S.earlier.approved && h('p', {}, `“${S.earlier.approved}”`)),
        talk(true), h('div', { class: 'row' }, btn('Save the record', save), btn('New call', () => { side.closeSession().catch(() => {}); side.end(); location.reload(); }, 'go'))];
      if (s === 'menu' || s === 'hold' || s === 'ringing') return [mascot(), h('h1', {}, s === 'menu' ? 'Rook is in the phone menu' : s === 'hold' ? 'Rook is waiting on hold' : S.phone ? 'Their phone is ringing' : S.talk ? 'Calling' : 'Someone is about to answer'), h('p', {}, s === 'ringing' ? 'Your screen will flash when they pick up.' : 'Your camera is off. You can look away.'), talk()];
      const q = S.question, names = sample?.answers ?? null;
      return [
        S.again && h('p', { class: 'wait', role: 'status' }, 'The signing connection dropped. Rook is reconnecting. You can still type or tap.'),
        stream && (S.ready || S.again) && !S.reading && !S.draft && chooser(),
        S.avatar && stream && (S.ready || S.again) && !S.reading && !S.draft && h('div', { class: 'signed' }, box, h('div', { class: 'under' }, h('span', { class: 'fine' }, 'Computer-generated signing'), S.heard && btn('Sign it again', () => sign(), 'small'))),
        talk(),
        q && !S.draft && !S.reading && h('div', { class: 'ask' }, h('p', { class: 'lab' }, 'They ask', h('span', { class: 'left' })), h('p', { class: 'q' }, q.short), q.unsure && h('p', { class: 'warn' }, `Rook is not sure if they said ${q.unsure}.`),
          q.options.length > 0 && h('div', { class: 'opts' }, q.options.map(o => btn(o, () => side.choose(o, q.id), 'opt')))),
        S.draft ? h('div', { class: 'ask' }, h('p', { class: 'lab' }, sample ? 'Rook read Maya’s signing as' : 'Rook read your signing as'), h('p', { class: 'q' }, S.draft.text), S.draft.theirs && [h('p', { class: 'theirs', lang: S.lang }, h('b', {}, `${tongue()}: `), S.draft.theirs), h('p', { class: 'fine' }, `Translated back: “${S.draft.back}”`)], S.draft.warning && h('p', { class: 'warn' }, S.draft.warning), h('div', { class: 'row' }, btn('Say it', () => side.confirm(S.draft.id), 'go big'), btn('Not that', () => side.discard())))
          : h('div', { class: 'reply' }, (S.ready || S.reading || S.again) && signer(() => {}, S.reading ? null : names), !S.reading && typing()),
        S.lines.at(-1)?.who === 'rook' && btn('Stop Rook’s voice', () => side.stopVoice(), 'small')];
    },
  };
  let need, go, planTimer = 0, loadFrom = Date.now();
  /** Next always works as a button. If something is missing, it says what and goes there. The boxes are read again, because a browser can fill them in without telling the page. */
  function next() {
    const at = l => [...main.querySelectorAll('label.field')].find(f => f.firstChild.textContent === l)?.querySelector('input'), number = at('Their phone number'), code = at('Passcode'), name = at('Your name');
    S.name = name.value; if (S.phone) { S.number = number.value; S.code = code.value; }
    const m = S.talk === null ? ['Choose who you are calling, at the top.', main.querySelector('.pick button')] : S.phone && S.number.replace(/\D/g, '').length < 8 ? ['Type their full phone number, starting with + and the country code.', number] : S.phone && !S.code.trim() ? ['Type the passcode.', code] : !S.name.trim() ? ['Type your name.', name] : null;
    if (m) { need.textContent = m[0]; m[1].scrollIntoView({ block: 'center' }); m[1].focus(); return; }
    S.code = S.code.trim(); const ac = new AudioContext(); localStorage.setItem('rook-name', S.name.trim()); busy('Connecting…', async () => { await connect(ac); S.screen = 'say'; })();
  }
  const later = () => { clearTimeout(planTimer); planTimer = setTimeout(sendPlan, 250); };
  const input = h('input', { maxLength: 400, 'aria-label': 'Type a reply', placeholder: 'Type a reply' });
  const typing = () => h('form', { class: 'type inline', onsubmit: e => { e.preventDefault(); const t = input.value.trim(); if (!t) return; side.choose(t, S.question?.id ?? null, 'type'); input.value = ''; } }, input, h('button', { class: 'b' }, 'Say it'));
  const WHO = { rook: 'Rook', clinic: 'Them', line: 'Phone line' };
  function talk(all = false) {
    // The question is shown large below, so it is not repeated here.
    const list = S.lines.filter((l, i) => l.who !== 'system' && (all || !S.question || S.question.short !== S.question.heard || l.text !== S.question.heard || i < S.lines.length - 2)).slice(all ? 0 : S.question || S.draft ? -2 : -4).filter((l, i, a) => all || !S.avatar || !S.question || S.draft || S.reading || l === a.findLast(x => x.who === 'clinic')); // beside the avatar, only their words stay
    return h('ol', { class: 'talk', 'aria-label': 'What was said' }, list.map(l => h('li', { class: l.who }, h('b', {}, l.kind === 'approved' || l.approvalId ? (sample ? 'Maya' : 'You') : WHO[l.who]), l.text, l.theirs && h('span', { class: 'theirs', lang: S.lang }, l.theirs))), S.talking && !all && h('li', { class: 'clinic dots' }, h('b', {}, 'Them'), 'Talking…'));
  }
  async function save() {
    const r = await fetch(`/api/calls/${call.id}/record`, { headers: { Authorization: `Bearer ${call.callerToken}` } }); if (!r.ok) return fail(new Error('The record is no longer available.'));
    const a = h('a', { href: URL.createObjectURL(await r.blob()), download: `rook-call-${new Date().toISOString().slice(0, 10)}.json` }); a.click();
  }
  function draw() {
    const typingNow = document.activeElement === input, on = S.screen === 'call' && !['done', 'refused', 'followup', 'incoming'].includes(S.state);
    // Keep a half-typed field alive while captions change around it.
    if (S.screen !== 'call' && main.contains(document.activeElement) && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) && S.screen === main.dataset.screen && !S.busy && !S.error) { if (S.screen !== 'say' || S.ready === main.ready) return; }
    root.dataset.state = S.screen === 'call' ? S.state : S.screen; main.dataset.screen = S.screen; main.ready = S.ready;
    status.textContent = S.offline && call ? 'Reconnecting…' : S.screen === 'call' ? LABEL[S.state] ?? '' : sample ? 'Maya’s phone' : 'New call'; end.hidden = !on;
    const top = main.dataset.was === `${S.screen}${S.state}` ? main.scrollTop : 0; main.dataset.was = `${S.screen}${S.state}`;
    main.replaceChildren(...[S.error && h('p', { class: 'err', role: 'alert' }, S.error), S.busy && h('p', { class: 'wait', role: 'status' }, S.busy), ...screens[S.screen]()].filter(Boolean).flat());
    if (typingNow && main.contains(input)) input.focus(); main.scrollTop = top;
    const t = main.querySelector('.talk'); if (t && S.screen === 'call' && !['done', 'refused', 'followup'].includes(S.state)) t.scrollTop = t.scrollHeight;
    main.querySelectorAll('video').forEach(v => v.play?.().catch(() => {}));
    clearInterval(tick); const beat = () => { time.textContent = on && since ? clock(Date.now() - since) : ''; const l = main.querySelector('.left'); if (l) l.textContent = ` ${clock(turnEnds - Date.now())} left`; const w = main.querySelector('.secs'); if (w) w.textContent = `${Math.round((Date.now() - loadFrom) / 1000)} s so far.`; }; beat(); if (on || (S.screen === 'say' && !S.ready)) tick = setInterval(beat, 1000);
  }
  if (sample) { S.screen = 'say'; const ac = new AudioContext(); busy('Connecting…', () => connect(ac))(); } else { draw(); fetch('/api/health').then(r => r.json()).then(j => { if (j.phone && location.hash === '#phone' && S.screen === 'start') { S.canPhone = S.phone = true; S.talk ??= true; draw(); } }).catch(() => {}); }
  addEventListener('pagehide', () => { closeCam(); side?.closeSession().catch(() => {}); });
  return { leave: async () => { closeCam(); await side?.closeSession().catch(() => {}); side?.end(); } };
}
