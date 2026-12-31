// Browser side of a Rook call. The app imports CallerSide; the clinic page imports ClinicSide.
const sleep = ms => new Promise(r => setTimeout(r, ms));
/** Chrome sends blurry video for the first seconds of a connection. This asks it to start at a quality IRIS can read. The minimum matters too: without it, quality falls between signs and IRIS misreads the next one. Other browsers ignore it. */
const sharpFromStart = sdp => sdp.split(/(?=^m=)/m).map(part => {
  if (!part.startsWith('m=video')) return part;
  const extra = 'x-google-start-bitrate=2500;x-google-min-bitrate=800';
  for (const [line, id] of part.matchAll(/^a=rtpmap:(\d+) (?:VP8|VP9|H264|AV1)\/90000\r?\n/gmi)) {
    const fmtp = new RegExp(`^(a=fmtp:${id} [^\\r\\n]*)`, 'm');
    part = fmtp.test(part) ? part.replace(fmtp, `$1;${extra}`) : part.replace(line, `${line}a=fmtp:${id} ${extra}\r\n`);
  }
  return part;
}).join('');

class Socket extends EventTarget {
  constructor(callId, token) { super(); this.q = `call=${callId}&token=${encodeURIComponent(token)}`; this.closed = false; this.tries = 0; this.open(); }
  open() {
    const ws = this.ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws?${this.q}`);
    ws.binaryType = 'arraybuffer';
    ws.onopen = () => { this.tries = 0; this.emit('link', { up: true }); };
    ws.onmessage = e => typeof e.data === 'string' ? this.got(JSON.parse(e.data)) : this.pcm?.(e.data);
    ws.onclose = () => { this.emit('link', { up: false }); if (!this.closed && this.tries++ < 8) setTimeout(() => this.open(), Math.min(400 * 2 ** this.tries, 8000)); };
  }
  got(m) { this.emit(m.type, m); this.emit('*', m); }
  emit(type, detail) { this.dispatchEvent(new CustomEvent(type, { detail })); }
  on(type, fn) { this.addEventListener(type, e => fn(e.detail)); return this; }
  send(m) { if (this.ws.readyState === 1) this.ws.send(m instanceof ArrayBuffer ? m : JSON.stringify(m)); }
  end() { this.closed = true; this.ws.close(); }
}

export class CallerSide extends Socket {
  constructor(callId, token) { super(callId, token); this.callId = callId; this.token = token; this.waits = new Set(); this.playAt = 0; this.turn = 0; this.pending = false; this.muted = false; }
  start() { this.send({ type: 'start' }); }
  accept() { this.send({ type: 'accept' }); }
  decline() { this.send({ type: 'decline' }); }
  confirm(draftId) { this.send({ type: 'confirm', draftId }); }
  discard() { this.send({ type: 'discard' }); }
  choose(text, questionId = null, via = 'tap') { this.send({ type: 'choose', text, via, questionId }); }
  stopVoice() { this.send({ type: 'stop' }); }
  hangUp() { this.send({ type: 'hangup' }); }

  /** Opens one Sign-Speak session. Call it from a tap, before the clinic answers. If it drops later, it is opened again. */
  async openSession({ avatar = false, ac: given = null } = {}) {
    this.avatar = avatar; this.emit('progress', { step: 'opening' });
    const ac = this.ac = given ?? new AudioContext(); void ac.resume();
    this.into = ac.createMediaStreamDestination();
    // A faint noise floor keeps audio flowing, so the end of a sentence is noticed.
    const nb = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate), nd = nb.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = (Math.random() * 2 - 1) * 0.0006;
    const floor = ac.createBufferSource(); floor.buffer = nb; floor.loop = true; floor.connect(this.into); floor.start();
    // A blank picture stands in until the camera is needed.
    const blank = Object.assign(document.createElement('canvas'), { width: 688, height: 512 }), bx = blank.getContext('2d');
    this.blankTimer = setInterval(() => { bx.fillStyle = '#777'; bx.fillRect(0, 0, 688, 512); }, 33);
    this.blank = blank.captureStream(30).getVideoTracks()[0];
    this.on('line.audio', m => this.lineAudio(m.audio)).on('pressed', () => this.stopLine()).on('state', m => { if (m.state !== 'menu' && m.state !== 'hold') this.stopLine(); });
    this.on('clinic.speech', m => { if (m.on) { this.turn++; this.unmute(); } else this.finishSpeech(); });
    await this.join(); this.pcm = b => this.clinicPcm(b);
  }
  async join() {
    const r = await fetch(`/api/calls/${this.callId}/session`, { method: 'POST', headers: { Authorization: `Bearer ${this.token}` }, body: JSON.stringify({ avatar: this.avatar }) });
    const s = await r.json(); if (!r.ok) throw Object.assign(new Error(s.error), { final: r.status === 429 || r.status === 404 });
    this.emit('progress', { step: 'connecting' });
    const pc = this.pc = new RTCPeerConnection({ iceServers: s.iceServers }), dc = this.dc = pc.createDataChannel('sign-speak-events'), mine = () => this.pc === pc && !this.leaving;
    dc.onmessage = e => { if (mine()) this.event(JSON.parse(e.data)); };
    dc.onclose = () => { if (mine() && this.up) this.lost('data channel closed'); };
    pc.ontrack = e => { if (e.track.kind === 'video') this.emit('avatar', { stream: new MediaStream([e.track]) }); };
    // A weak network can show as "disconnected" for a few seconds and then recover, so it is given time.
    pc.onconnectionstatechange = () => { clearTimeout(this.wobble); if (!mine() || !this.up) return; if (pc.connectionState === 'failed') this.lost('connection failed'); else if (pc.connectionState === 'disconnected') this.wobble = setTimeout(() => { if (mine() && pc.connectionState !== 'connected') this.lost('no connection for 5 seconds'); }, 5000); };
    pc.addTrack(this.into.stream.getAudioTracks()[0], this.into.stream);
    this.video = pc.addTrack(this.blank, new MediaStream([this.blank]));
    const admitted = this.next(m => m.type === 'session.admitted' || (m.type === 'error' && m.fatal), 90_000);
    await pc.setLocalDescription(await pc.createOffer());
    await Promise.race([new Promise(r => { pc.onicegatheringstatechange = () => pc.iceGatheringState === 'complete' && r(); }), sleep(2500)]);
    const a = await fetch(s.url, { method: 'POST', headers: { Authorization: `Bearer ${s.secret}`, 'Content-Type': 'application/sdp' }, body: pc.localDescription.sdp });
    if (a.status !== 201) throw new Error('Could not open the signing session.');
    this.leave = () => fetch(new URL(a.headers.get('Location'), s.url), { method: 'DELETE', keepalive: true, headers: { Authorization: `Bearer ${s.secret}` } }).catch(() => {});
    await pc.setRemoteDescription({ type: 'answer', sdp: sharpFromStart(await a.text()) });
    const ok = await admitted; if (ok?.type !== 'session.admitted') throw Object.assign(new Error(ok?.error?.message ?? 'The signing session did not start.'), { final: /credit|quota|suspended/.test(ok?.error?.code ?? '') });
    this.up = true; this.pending = false; this.muted = false; this.emit('session', { ready: true });
  }
  /** The connection is gone. Says so, then opens a new one. */
  async lost(why, final = false) {
    if (this.reviving || this.leaving) return; this.reviving = true; this.up = false; this.gen = (this.gen ?? 0) + 1; clearTimeout(this.wobble);
    this.send({ type: 'trouble', what: why.slice(0, 150) });
    for (const x of this.waits) x.r(null); this.waits.clear();
    for (let i = 0; i < 4 && !final && !this.leaving; i++) {
      this.emit('session', { ready: false, again: true }); await sleep(i * 2000);
      const old = this.pc; void this.leave?.(); this.leave = null; this.pc = null; old?.close();
      try { await this.join(); this.reviving = false; this.send({ type: 'trouble', what: `back after ${i + 1} tries` }); return; } catch (e) { final = Boolean(e.final); this.send({ type: 'trouble', what: `could not reopen: ${e.message}`.slice(0, 150) }); }
    }
    this.reviving = false; if (!this.leaving) this.emit('session', { ready: false, again: false });
  }
  /** Resolves to true once signing can be read. */
  whenUp(ms = 25_000) { return this.up ? Promise.resolve(true) : new Promise(r => { const h = e => { if (e.detail.ready || !e.detail.again) done(e.detail.ready); }, done = v => { this.removeEventListener('session', h); r(v); }; this.addEventListener('session', h); setTimeout(() => done(Boolean(this.up)), ms); }); }
  async closeSession() { this.leaving = true; this.up = false; clearInterval(this.blankTimer); await this.leave?.(); this.pc?.close(); this.pc = null; this.ac?.close(); }

  event(m) {
    for (const x of [...this.waits]) if (x.f(m)) { this.waits.delete(x); x.r(m); }
    if (m.type === 'asr.transcript.delta') { if (!this.pending) this.send({ type: 'hearing' }); this.pending = true; }
    if (m.type === 'asr.transcript.done') { this.pending = false; this.finals = (this.finals ?? 0) + 1; }
    if (m.type === 'asr.transcript.delta') this.emit('clinic.partial', { text: m.text });
    if (m.type === 'asr.transcript.done' && m.text) this.send({ type: 'heard', text: m.text });
    if (m.type === 'slr.transcript.delta') this.emit('signing.partial', { text: m.text });
    if (m.type === 'session.waiting') this.emit('progress', { step: 'waiting', ahead: m.queue_position ?? null });
    if (m.type === 'slg.render.started') this.emit('avatar.signing', {});
    if (m.type === 'error') { this.why = `${m.error?.code ?? ''} ${m.error?.message ?? ''}`.trim(); if (!m.fatal) this.send({ type: 'trouble', what: this.why.slice(0, 150) || 'error' }); else if (this.up) this.lost(`fatal ${this.why}`, /credit|quota|suspended/.test(m.error?.code ?? '')); }
    if (m.type === 'session.ended' && this.up) this.lost(`session ended: ${m.reason}`);
  }
  next(f, ms) { return new Promise(r => { const x = { f, r }; this.waits.add(x); setTimeout(() => { if (this.waits.delete(x)) r(null); }, ms); }); }
  tell(m) { if (this.dc?.readyState === 'open') this.dc.send(JSON.stringify({ event_id: crypto.randomUUID(), ...m })); }

  /** Shows a camera or clip track to IRIS and starts reading. */
  async startSigning(track) {
    // The new picture needs a moment to arrive in good quality. Starting too early makes IRIS misread the first sign.
    await this.video.replaceTrack(track); await sleep(600); this.tell({ type: 'slr.start' }); await sleep(150);
  }
  /** Stops reading. The text comes back from the server as a draft to check. */
  async stopSigning() {
    await sleep(250); // the last sign is still on its way
    const done = this.next(m => m.type === 'slr.transcript.done', 9000); this.tell({ type: 'slr.stop' });
    const gen = this.gen, m = await done; if (gen !== this.gen || !this.up) return null; // the connection dropped, so there is nothing to judge
    await this.video.replaceTrack(this.blank); this.send({ type: 'signed', text: m?.text ?? '' }); return m?.text ?? '';
  }

  clinicPcm(buf) {
    const pcm = new Int16Array(buf); if (!pcm.length || !this.ac) return;
    const b = this.ac.createBuffer(1, pcm.length, 16000), d = b.getChannelData(0); for (let i = 0; i < pcm.length; i++) d[i] = pcm[i] / 32768;
    const s = this.ac.createBufferSource(); s.buffer = b; s.connect(this.into);
    this.playAt = Math.max(this.playAt, this.ac.currentTime + 0.06); s.start(this.playAt); this.playAt += b.duration;
  }
  /** Like a real phone line: a key press cuts the menu off. */
  stopLine() { this.lineNo = (this.lineNo ?? 0) + 1; if (!this.line) return; try { this.line.stop(); } catch { /* already ended */ } this.line = null; this.playAt = 0; this.finishSpeech(); }
  async lineAudio(url) {
    this.stopLine(); const no = this.lineNo;
    const b = await this.ac.decodeAudioData(await (await fetch(url)).arrayBuffer()), s = this.ac.createBufferSource();
    if (no !== this.lineNo) return;
    this.line = s; s.buffer = b; s.connect(this.into); s.start(); this.playAt = this.ac.currentTime + b.duration; await sleep(b.duration * 1000 + 700);
    // The last words can arrive in several pieces, so wait until nothing more is on its way.
    for (let i = 0, still = 0; i < 12 && still < 3 && no === this.lineNo; i++) { const n = this.finals ?? 0; if (this.pending && still) await this.finishSpeech(); else await sleep(450); still = this.pending || n !== (this.finals ?? 0) ? 1 : still + 1; }
    if (no === this.lineNo) this.send({ type: 'line.done' }); // the whole recording has been heard
  }
  /** Muting for a moment makes speech recognition finish the sentence now, not seconds later. */
  async finishSpeech() {
    const turn = this.turn, no = this.lineNo;
    await sleep(Math.max(0, (this.playAt - this.ac.currentTime) * 1000) + 200);
    if (turn !== this.turn || no !== this.lineNo || !this.pending) return; // they started again, or the text is already in
    const done = this.next(m => m.type === 'asr.transcript.done', 1500); this.tell({ type: 'asr.mute' }); this.muted = true; await done; this.unmute();
  }
  unmute() { if (this.muted) { this.muted = false; this.tell({ type: 'asr.unmute' }); } }
}

const TAP = `registerProcessor('tap', class extends AudioWorkletProcessor {
  constructor() { super(); this.pos = 0; this.out = []; }
  process([[ch]]) { if (!ch) return true; const step = sampleRate / 16000;
    for (; this.pos < ch.length; this.pos += step) this.out.push(ch[Math.floor(this.pos)]); this.pos -= ch.length;
    if (this.out.length >= 640) { const f = new Float32Array(this.out.splice(0)); this.port.postMessage(f, [f.buffer]); } return true; } });`;

export class ClinicSide extends Socket {
  answer() { this.send({ type: 'answer' }); }
  callBack() { this.send({ type: 'callback' }); }
  hangUp() { this.send({ type: 'hangup' }); }
  say(text) { this.send({ type: 'say', text }); }

  /** Uses the browser's own speech recognition for other languages. Each finished sentence is sent as text. */
  hearIn(tag, stream) {
    const R = globalThis.SpeechRecognition ?? globalThis.webkitSpeechRecognition; if (!R) return false;
    const track = stream.getAudioTracks()[0]; let r = null, text = '', drop = false, fails = 0;
    const open = () => {
      if (r || this.closed || this.quiet || track.readyState !== 'live') return;
      r = new R(); r.lang = tag; r.continuous = true; r.interimResults = true; text = ''; drop = false; let rest = '';
      r.onresult = e => { fails = 0; rest = ''; for (let i = e.resultIndex; i < e.results.length; i++) e.results[i].isFinal ? text += ` ${e.results[i][0].transcript}` : rest += e.results[i][0].transcript; };
      r.onerror = e => { if (e.error === 'not-allowed' || e.error === 'service-not-allowed' || e.error === 'language-not-supported') { fails = 9; this.emit('deaf', {}); } else if (e.error !== 'no-speech' && e.error !== 'aborted') fails++; };
      r.onend = () => { const t = `${text} ${rest}`.trim(); r = null; if (t && !drop) this.say(t); if (fails < 5) setTimeout(open, fails ? 500 * fails : 0); else this.emit('deaf', {}); };
      try { r.start(track); } catch { r = null; fails = 9; this.emit('deaf', {}); }
    };
    this.sentence = () => { try { r?.stop(); } catch { /* already stopping */ } };
    this.hold = on => { if (on) { drop = true; try { r?.abort(); } catch { /* already stopped */ } } else open(); };
    open(); return true;
  }
  /** Streams the microphone while someone is talking. */
  async listen(stream, tag = null) {
    stream ??= await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    if (tag && !this.hearIn(tag, stream)) { stream.getTracks().forEach(t => t.stop()); throw new Error('no speech recognition'); }
    const pause = tag ? 800 : 550, sound = b => { if (!tag) this.send(b); };
    const frames = this.frames(stream), ac = frames ? null : this.ac = new AudioContext(); let node = { port: {} };
    if (ac) {
      await ac.resume(); const url = URL.createObjectURL(new Blob([TAP], { type: 'text/javascript' })); await ac.audioWorklet.addModule(url); URL.revokeObjectURL(url);
      node = this.node = new AudioWorkletNode(ac, 'tap'); ac.createMediaStreamSource(stream).connect(node); node.connect(ac.destination);
    }
    let talking = false, loud = 0, quiet = 0, heardAt = 0; const before = [];
    // A microphone that is muted or unplugged mid-sentence stops sending. That counts as silence.
    setInterval(() => { if (talking && performance.now() - heardAt > pause + 150) { talking = false; loud = 0; this.send({ type: 'speech', on: false }); this.sentence?.(); } }, 150);
    node.port.onmessage = ({ data }) => {
      heardAt = performance.now();
      if (this.quiet) { before.length = 0; loud = 0; if (talking) { talking = false; this.send({ type: 'speech', on: false }); } return; } // Rook's own voice is playing
      let e = 0; for (const v of data) e += v * v; const level = Math.sqrt(e / data.length), ms = data.length / 16;
      this.emit('level', { level });
      const pcm = new Int16Array(data.length); for (let i = 0; i < data.length; i++) pcm[i] = Math.max(-1, Math.min(1, data[i])) * 32767;
      if (level > 0.012) { loud += ms; quiet = 0; } else { quiet += ms; if (!talking) loud = 0; }
      if (!talking) { before.push(pcm.buffer); if (before.length > 10) before.shift(); }
      if (!talking && loud >= 80) { talking = true; this.send({ type: 'speech', on: true }); for (const b of before.splice(0)) sound(b); return; }
      if (talking) { sound(pcm.buffer); if (quiet >= pause) { talking = false; loud = 0; this.send({ type: 'speech', on: false }); this.sentence?.(); } }
    };
    if (frames) void frames(node.port.onmessage);
  }
  /** Reads the microphone track directly where the browser allows it. Going through an AudioContext can lose sound on long calls. */
  frames(stream) {
    const track = stream.getAudioTracks()[0]; if (!('MediaStreamTrackProcessor' in globalThis) || !track || this.viaContext) return null;
    return async give => {
      const r = new MediaStreamTrackProcessor({ track, maxBufferSize: 200 }).readable.getReader(); let out = [], pos = 0;
      for (;;) {
        const { value: f, done } = await r.read(); if (done) return;
        const x = new Float32Array(f.numberOfFrames), step = f.sampleRate / 16000; f.copyTo(x, { planeIndex: 0, format: 'f32-planar' }); f.close();
        for (; pos < x.length; pos += step) out.push(x[Math.floor(pos)]); pos -= x.length;
        if (out.length >= 640) { give({ data: Float32Array.from(out) }); out = []; }
      }
    };
  }
}
