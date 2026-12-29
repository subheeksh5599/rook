(() => {
  const root = document.documentElement;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const moving = () => root.classList.contains('motion');
  const icon = (n) => `<svg class="ic" aria-hidden="true"><use href="#i-${n}"/></svg>`;

  /* ---------- Download button ---------- */
  const apk = (() => {
    const raw = String(window.ROOK_APK_URL || '').trim();
    if (!raw) return '';
    try {
      const u = new URL(raw, location.href);
      return /^(https?|file):$/.test(u.protocol) ? u.href : '';
    } catch { return ''; }
  })();

  $$('[data-cta]').forEach((box) => {
    const btn = $('.btn', box);
    if (!apk) return;
    const a = document.createElement('a');
    a.className = 'btn live';
    a.href = apk;
    a.setAttribute('download', '');
    a.setAttribute('aria-describedby', btn.getAttribute('aria-describedby'));
    a.innerHTML = `${icon('download')}Download the Android app`;
    btn.replaceWith(a);
    $('[data-note]', box).textContent = 'This is an APK file. Open this page on your Android phone to install it.';
  });

  const wide = matchMedia('(min-width: 1000px)');
  const drawQr = () => {
    const box = $('[data-qr]');
    if (!apk || !wide.matches || !box.hidden || !location.protocol.startsWith('http')) return;
    const s = document.createElement('script');
    s.src = 'vendor/qrcode.js';
    s.onload = () => {
      const page = location.origin + location.pathname + '#download';
      const qr = qrcode(0, 'M');
      qr.addData(page);
      qr.make();
      box.innerHTML = qr.createSvgTag({ cellSize: 4, margin: 16, scalable: true }) + '<p>Scan to open this page on your phone.</p>';
      const svg = $('svg', box);
      svg.setAttribute('role', 'img');
      svg.setAttribute('aria-label', 'QR code that opens this page on your phone');
      box.hidden = false;
    };
    document.head.append(s);
  };
  drawQr();
  wide.addEventListener('change', drawQr);

  /* ---------- Eyes follow the pointer ---------- */
  const lookers = $$('.eye, [data-eyes]');
  let px = innerWidth * .8, py = innerHeight * .7, queued = false;
  const look = () => {
    queued = false;
    if (!moving()) return;
    const at = lookers.map((el) => el.getBoundingClientRect());
    lookers.forEach((el, i) => {
      const r = at[i];
      if (r.bottom < 0 || r.top > innerHeight || !r.width) return;
      const dx = px - (r.left + r.width / 2), dy = py - (r.top + r.height * .45);
      const d = Math.hypot(dx, dy) || 1, k = Math.min(1, d / 160);
      el.style.setProperty('--ex', (dx / d * k).toFixed(3));
      el.style.setProperty('--ey', (dy / d * k).toFixed(3));
    });
  };
  const askLook = () => { if (!queued) { queued = true; requestAnimationFrame(look); } };
  addEventListener('pointermove', (e) => { px = e.clientX; py = e.clientY; askLook(); }, { passive: true });
  addEventListener('pointerdown', (e) => { px = e.clientX; py = e.clientY; askLook(); }, { passive: true });
  askLook();

  /* ---------- Things that react when they come into view ---------- */
  const seen = new IntersectionObserver((es) => es.forEach((e) => {
    if (e.isIntersecting) { e.target.classList.add('seen'); seen.unobserve(e.target); askLook(); }
  }), { threshold: .35 });
  $$('.slips, .cal, .stickers, .landline, .rook.wave').forEach((el) => seen.observe(el));

  /* ---------- Signed clips: loop with a rest, only while visible ---------- */
  const clips = $$('.clip').map((fig) => {
    const v = $('video', fig), b = $('[data-clip]', fig);
    const c = { v, b, visible: false, wants: moving(), rest: 0 };
    const label = () => { $('.t', b).textContent = c.wants ? 'Pause clip' : 'Play clip'; };
    c.sync = () => {
      clearTimeout(c.rest);
      if (c.wants && c.visible) v.play().catch(() => { c.wants = false; label(); });
      else v.pause();
      label();
    };
    v.addEventListener('ended', () => { c.rest = setTimeout(() => { if (c.wants && c.visible) c.sync(); }, 1400); });
    b.hidden = false;
    b.addEventListener('click', () => { c.wants = !c.wants; c.sync(); });
    new IntersectionObserver(([e]) => { c.visible = e.isIntersecting; c.sync(); }, { threshold: .3 }).observe(v);
    label();
    return c;
  });

  /* ---------- Hero example call ---------- */
  const demo = $('[data-demo]'), scenes = $$('.scene', demo), hv = $('video', demo);
  const lengths = [7400, 3000, 3400, 3200];
  let scene = 0, sceneTimer = 0, demoVisible = true;
  const show = (i) => {
    scene = i;
    scenes.forEach((s, k) => s.classList.toggle('on', k === i));
    if (i === 0) { hv.currentTime = 0; hv.play().catch(() => {}); }
    clearTimeout(sceneTimer);
    sceneTimer = setTimeout(() => show((i + 1) % scenes.length), lengths[i]);
  };
  const demoSync = () => {
    clearTimeout(sceneTimer);
    if (moving() && demoVisible) show(scene); else hv.pause();
  };
  new IntersectionObserver(([e]) => { demoVisible = e.isIntersecting; demoSync(); }).observe(demo);

  /* ---------- On hold: scroll is the clock ---------- */
  const hold = $('[data-hold]'), stage = $('.stage', hold), digits = $$('.clock span', hold), bubbles = $$('.pile li', hold);
  let holdRaf = 0, last = -1;
  const setClock = (p) => {
    const t = Math.round(p * 1458), s = String(Math.floor(t / 60)).padStart(2, '0') + String(t % 60).padStart(2, '0');
    digits.forEach((d, i) => { if (d.textContent !== s[i]) d.textContent = s[i]; });
  };
  const tick = () => {
    const r = hold.getBoundingClientRect();
    const p = Math.min(1, Math.max(0, -r.top / (r.height - innerHeight)));
    if (p !== last) {
      last = p;
      const w = Math.min(1, p / .74);
      hold.style.setProperty('--p', w.toFixed(4));
      setClock(w);
      bubbles.forEach((b) => b.classList.toggle('in', p >= +b.dataset.at));
      stage.classList.toggle('pickup', p > .76);
    }
    holdRaf = requestAnimationFrame(tick);
  };
  const holdIo = new IntersectionObserver(([e]) => {
    cancelAnimationFrame(holdRaf);
    if (e.isIntersecting && moving()) holdRaf = requestAnimationFrame(tick);
  });
  const holdSync = () => {
    cancelAnimationFrame(holdRaf);
    holdIo.disconnect();
    last = -1;
    if (moving()) holdIo.observe(hold);
    else { hold.style.removeProperty('--p'); stage.classList.remove('pickup'); setClock(.62); }
  };
  holdSync();

  /* ---------- Your rules ---------- */
  const rules = $('[data-rules]');
  const says = {
    no: ['\u201cShe would rather not share that. Is there another way to find her booking?\u201d', 'You said no, so Rook says no. Politely.', ''],
    yes: ['\u201cShe is happy to share that. Her date of birth is\u2026\u201d', 'You said yes, so Rook reads out the date you approved. Nothing else.', 'You tapped Share it'],
    quiet: ['\u201cShe will follow up with you about that.\u201d', 'You did not answer in time. Rook never guesses.', 'No answer yet']
  };
  $$('.choices button', rules).forEach((b) => b.addEventListener('click', () => {
    const [line, why, card] = says[b.dataset.v];
    rules.dataset.pick = b.dataset.v;
    $$('.choices button', rules).forEach((x) => x.setAttribute('aria-pressed', x === b));
    $('[data-line]', rules).textContent = line;
    $('[data-why]', rules).textContent = why;
    $('.tapcard', rules).innerHTML = card && `${icon(b.dataset.v === 'yes' ? 'check' : 'pause')}<span>${card}</span>`;
  }));

  /* ---------- Pause motion ---------- */
  const mb = $('[data-motion]');
  const setMotion = (on) => {
    root.classList.toggle('motion', on);
    mb.innerHTML = icon(on ? 'pause' : 'play') + `<span>${on ? 'Pause motion' : 'Play motion'}</span>`;
    clips.forEach((c) => { c.wants = on; c.sync(); });
    demoSync();
    holdSync();
    askLook();
  };
  /* Still by default when the device asks for it, but anyone can turn motion on. The choice is remembered. */
  mb.innerHTML = icon(moving() ? 'pause' : 'play') + `<span>${moving() ? 'Pause' : 'Play'} motion</span>`;
  mb.hidden = false;
  mb.addEventListener('click', () => {
    setMotion(!moving());
    try { localStorage.setItem('rook-motion', moving() ? 'on' : 'off'); } catch {}
  });
  reduce.addEventListener('change', () => setMotion(!reduce.matches));
})();
