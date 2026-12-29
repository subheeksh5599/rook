"""Builds the demo film from the filmed calls, Rook's real voice lines and the narration.
Usage: python3 experiments/film/build.py [stills]   (first run capture.mjs for both calls, then the narration)"""
import bisect, html, json, pathlib, subprocess, sys
P = pathlib.Path(__file__).resolve().parents[2]; F = P / 'experiments/out/film'; W = F / 'voice'
words = json.loads((W / 'words.json').read_text()); text = {l.split('|')[0]: l.split('|')[3] for l in (W / 'plan.txt').read_text().splitlines()}
log = {k: json.loads((F / k / 'log.json').read_text()) for k in ('dentist', 'dentista')}
def mark(k, name, nth=0): return [m['t'] for m in log[k]['marks'] if m['name'] == name][nth]
D = lambda n, i=0: mark('dentist', n, i); E = lambda n, i=0: mark('dentista', n, i)
FULL, L, TOP, SG, ES = (640, 398, 1.36), (420, 296, 1.98), (420, 292, 1.98), (440, 416, 1.7), (430, 345, 1.75)  # what the camera looks at: x, y, zoom
t, shots, audio, caps, tags, cards = 0.0, [], [], [], [], []
def shot(k, a, b, dur=None, cam=FULL, to=None, tag=None):
    """Footage k from second a to b, played over dur seconds."""
    global t; dur = dur or b - a; shots.append({'k': k, 't0': t, 't1': t + dur, 'a': a, 'b': b, 'cam': cam, 'to': to or cam}); tag and tags.append([t, t + dur, tag]); t += dur
def say(i, at): audio.append((W / f'wav/{i}.wav', at, 1.0)); caps.append({'t0': at, 't1': at + words[i]['dur'] + .25, 'w': [[w, at + s] for w, s in words[i]['words']]}); return at + words[i]['dur']
def rook(f, at, line, dur): audio.append((F / 'dentist' / f, at, 1.0)); caps.append({'t0': at, 't1': at + dur + .3, 'who': 'Rook, on the call', 'line': line})
def card(i, kind, pad=.6): 
    global t; cards.append({'t0': t, 't1': t + words[i]['dur'] + pad + .3, 'kind': kind}); say(i, t + .3); t += words[i]['dur'] + pad + .3
d = lambda i: words[i]['dur']
V = {m['t']: m['text'] + '.mp3' for m in log['dentist']['marks'] if m['name'] == 'voice'}; voice = lambda after: next(f for s, f in sorted(V.items()) if s >= after - .2)
card('L01', 'open'); card('L02', 'name')
s = t + .2; say('L03', s); shot('dentist', D('request') + .3, D('request') + .3 + d('L03') + .9, cam=(440, 330, 1.7), tag='Maya signs to Rook')
s = t + .2; say('L04', s); p = D('plan'); shot('dentist', p + .1, p + 3.0, d('L04') + .9, cam=TOP, to=(420, 400, 1.98), tag='She checks it first')
s = t + .2; say('L05', s); c = D('click call'); shot('dentist', c + 2, c + 5, 2.4, cam=FULL, tag='Menu and hold, shortened'); shot('dentist', D('hold') + .2, D('hold') + 3, d('L05') + .6 - 2.4, cam=FULL, to=(500, 400, 1.6), tag='Menu and hold, shortened')
s = t + .1; say('L06', s); a = D('answered'); shot('dentist', a - 1.6, a, d('L06') + .3, cam=FULL)
v = voice(a); rook(v, t, "Hi, I'm an AI assistant calling for Maya Lee, who is Deaf.", 3.9); shot('dentist', a, a + 4.1, cam=FULL, tag='Real sound from the call'); OPEN = v
s = t + .1; say('L07', s); q = D('question'); shot('dentist', q - .1, q + 2.1, d('L07') + .5, cam=FULL, to=L, tag='Rook asks before it shares')
s = t + .1; say('L07b', s); z = D('click sign language'); shot('dentist', z - 1.6, z, 2.2, cam=(440, 440, 1.6), tag='Text or sign language'); shot('dentist', z, z + 5.2, d('L07b') + .5 - 2.2, cam=(440, 440, 1.6), tag='Text or sign language')
s = t + .1; say('L08', s); g = D('click sign'); r = D('read'); shot('dentist', g + .3, r - .1, 3.4, cam=SG, tag='IRIS 5 is reading her signing'); shot('dentist', r, r + 2.4, d('L08') + .4 - 3.4, cam=L)
s = t + .1; say('L09', s); shot('dentist', r + 1, r + 2.4, d('L09') + .5, cam=L)
y = D('click say'); v = voice(y); rook(v, t + .1, 'No, I won’t share that.', 1.9); shot('dentist', y, y + 2.9, cam=FULL, tag='Real sound from the call')
s = t + .1; say('L10', s); q = D('question', 1); shot('dentist', q - .1, q + 2, d('L10') + .5, cam=FULL, to=L)
g, r, y = D('click sign', 1), D('read', 1), D('click say', 1); shot('dentist', g + .3, r - .1, 2.6, cam=SG, tag='IRIS 5 is reading her signing'); shot('dentist', r, y, 1.9, cam=ES)
v = voice(y); rook(v, t + .1, 'Yes, I can come on Tuesday afternoon.', 2.1); shot('dentist', y, y + 2.9, cam=FULL, tag='Real sound from the call')
s = t + .1; say('L11', s); b = D('booked'); shot('dentist', b + .3, b + 3.8, d('L11') + .7, cam=L)
s = t + .1; say('L12', s); i = D('incoming'); shot('dentist', i + .1, i + 2, 2.4, cam=FULL, tag='They call back'); g, r, y = D('click sign', 2), D('read', 2), D('click say', 2); shot('dentist', g + .3, r - .1, 3.2, cam=SG, tag='They call back'); shot('dentist', r, y, 1.6, cam=L)
v = voice(y); rook(v, t + .1, 'Yes, I can come on Monday morning.', 2.4); shot('dentist', y, y + 3, cam=FULL, tag='Real sound from the call')
s = t + .1; say('L13', s); q = E('question', 1); shot('dentista', q - .1, q + 2.1, d('L13') + .5, cam=FULL, to=L, tag='A call in Spanish')
g, r, y = E('click sign', 1), E('read', 1), E('click say', 1); s = t + 1.6; shot('dentista', g + .5, r - .1, 1.8, cam=SG, tag='A call in Spanish'); say('L14', s); shot('dentista', r, y, d('L14') + .3, cam=ES, tag='A call in Spanish')
shot('dentista', y, y + 2.6, cam=FULL, tag='Rook says it in Spanish')
card('L15', 'how', .8); card('L16', 'honest', .8); card('L17', 'end', 2.6)
END = round(t, 2); print('length', END)
for s in shots: s['f'] = [[round(ft, 3), n] for ft, n in log[s['k']]['frames']]
frames = {k: [[round(ft, 3), n] for ft, n in log[k]['frames']] for k in log}
for s in shots: del s['f']
import array, math, wave
RATE = 48000; total = array.array('f', bytes(4 * int(END * RATE)))
for f, at, _ in audio:  # each line gets one plain gain, so all voices are equally loud
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(f), '-ac', '1', '-ar', str(RATE), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    x = array.array('f'); x.frombytes(raw)
    if f.name == OPEN: x = x[:int(3.85 * RATE)]; n = RATE // 10; x[-n:] = array.array('f', [v * (1 - k / n) for k, v in enumerate(x[-n:])])
    blocks = [math.sqrt(sum(v * v for v in x[k:k + 4800]) / 4800) for k in range(0, len(x) - 4800, 4800)]; loud = [v for v in blocks if v > max(blocks) * .1]
    gain = min(.11 / math.sqrt(sum(v * v for v in loud) / len(loud)), .89 / max(abs(v) for v in x)); o = int(at * RATE)
    for k, v in enumerate(x):
        if o + k < len(total): total[o + k] += v * gain
with wave.open(str(F / 'sound.wav'), 'wb') as w: w.setnchannels(2); w.setsampwidth(2); w.setframerate(RATE); w.writeframes(array.array('h', [max(-32000, min(32000, int(v * 32767))) for v in total for _ in (0, 1)]).tobytes())
spans = sorted((at, at + float(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', str(f)], capture_output=True, text=True).stdout) if f.name != OPEN else at + 3.85) for f, at, _ in audio)
for (a0, a1), (b0, _) in zip(spans, spans[1:]):
    if b0 < a1: print('VOICES OVERLAP at', round(b0, 2))
logo = (P / 'docs/media/logo.svg').read_text()
data = json.dumps({'shots': shots, 'frames': frames, 'caps': caps, 'tags': tags, 'cards': cards, 'end': END})
(F / 'film.html').write_text("""<!doctype html><meta charset=utf-8><style>
@font-face{font-family:Bagel;src:url(FONTS/bagel-fat-one.woff2)}@font-face{font-family:Fig;src:url(FONTS/figtree.woff2);font-weight:300 900}
*{margin:0;box-sizing:border-box}body{width:1920px;height:1080px;overflow:hidden;background:#FFC814;color:#151238;font-family:Fig,sans-serif}
#w{position:absolute;left:0;top:0;width:1920px;height:918px;overflow:hidden}#v{position:absolute;left:0;top:0;width:1280px;height:800px;transform-origin:0 0}
.card{position:absolute;inset:0;display:none;flex-direction:column;justify-content:center;align-items:flex-start;padding:0 150px 160px}
h1,h2{font-family:Bagel;font-weight:400;letter-spacing:-.01em;line-height:1}h1{font-size:210px}h2{font-size:104px}.big{font-size:56px;font-weight:700;line-height:1.3;margin-top:30px}.sub{font-size:38px;font-weight:600;line-height:1.4;margin-top:26px}
#open{background:#FF9AD1}#how{background:#8CD3FF}#honest{background:#fff}#name svg,#end svg{width:760px;height:760px;position:absolute;right:60px;top:90px}
#how ul{list-style:none;padding:0;margin-top:44px;display:grid;grid-template-columns:1fr 1fr;gap:26px 50px;width:100%}#how li{font-size:37px;font-weight:600;line-height:1.3;background:#fff;border-radius:26px;padding:26px 32px}#how b{display:block;font-size:44px;font-weight:800}
#honest ul{padding:0;list-style:none;margin-top:36px}#honest li{font-size:48px;font-weight:650;line-height:1.35;margin-top:20px}
#cap{position:absolute;left:50%;top:930px;height:134px;transform:translateX(-50%);width:max-content;max-width:1840px;flex-direction:column;justify-content:center;background:#151238;color:#fff;border-radius:28px;padding:6px 38px;font-size:44px;font-weight:700;line-height:1.28;text-align:center;display:none}#cap i{display:block;font-style:normal;font-size:28px;color:#FFC814;font-weight:700}#cap span{color:#a9a6c6}#cap span.on{color:#fff}
#tag{position:absolute;right:36px;top:30px;border:5px solid #151238;background:#FF5232;color:#151238;font-weight:800;font-size:34px;padding:12px 24px;border-radius:18px;display:none}
#bar{position:absolute;left:0;bottom:0;height:10px;background:#FF5232}
</style><div id=w><img id=v></div><section class=card id=open><h2 style="max-width:1300px;font-size:150px">Your dentist wants you to call.</h2><p class=big>You are Deaf, and you sign.</p></section>
<section class=card id=name><h1>Rook</h1><p class=big style="max-width:1000px">Phone calls in ASL</p>LOGO</section>
<section class=card id=how><h2>Built on Sign-Speak</h2><ul><li><b>IRIS 5</b>reads Maya’s signing live</li><li><b>Speech to text</b>hears the other person in English</li><li><b>Signing avatar</b>shows their words in ASL</li><li><b>Translation</b>between English and Spanish or French</li><li><b>Text to speech</b>gives Rook its English voice</li></ul></section>
<section class=card id=honest><h2>What you just saw</h2><ul><li>Two browsers on a live Rook call. Waits are shortened.</li><li>Both signers are computer-generated avatars.</li><li>We played the dentist.</li><li>No fluent signer has tested Rook yet.</li><li>Calling ordinary phones is built, but not yet tried on a real one.</li></ul></section>
<section class=card id=end><h1>Rook</h1><p class=big>You sign. Rook makes the call.</p><p class=sub>rook-asl.vercel.app</p>LOGO</section><div id=tag></div><div id=cap></div><div id=bar></div><script>
const D=DATA,$=i=>document.getElementById(i),cache={},ease=x=>x<.5?2*x*x:1-(-2*x+2)**2/2;
window.seek=async t=>{const s=D.shots.find(s=>t>=s.t0&&t<s.t1),v=$('v');v.style.display=s?'block':'none';
if(s){const k=(t-s.t0)/(s.t1-s.t0),at=s.a+(s.b-s.a)*k,fs=D.frames[s.k];let i=0,j=fs.length-1;while(i<j){const m=(i+j+1)>>1;fs[m][0]<=at?i=m:j=m-1}const src=s.k+'/f/'+fs[i][1];if(v.dataset.s!==src){v.dataset.s=src;v.src=src;await v.decode()}
const e=ease(Math.min(1,k*1.6)),c=[0,1,2].map(n=>s.cam[n]+(s.to[n]-s.cam[n])*e);v.style.transform=`translate(${960-c[0]*c[2]}px,${459-c[1]*c[2]}px) scale(${c[2]})`}
for(const c of D.cards)$(c.kind).style.display=t>=c.t0&&t<c.t1?'flex':'none';
const g=D.tags.find(g=>t>=g[0]&&t<g[1]);$('tag').style.display=g?'block':'none';if(g)$('tag').textContent=g[2];
const c=D.caps.find(c=>t>=c.t0&&t<c.t1);$('cap').style.display=c?'flex':'none';if(c){if(c.line)$('cap').innerHTML='<i>'+c.who+'</i>'+c.line;else{let parts=[],cur=[];for(const w of c.w){cur.push(w);if(/[.?]$/.test(w[0])&&cur.map(x=>x[0]).join(' ').length>24){parts.push(cur);cur=[]}}if(cur.length)parts.push(cur);const p=parts.filter(p=>p[0][1]<=t+.05).at(-1)??parts[0];$('cap').innerHTML='<p>'+p.map(w=>`<span class="${t>=w[1]-.03?'on':''}">${w[0]}</span>`).join(' ').replace(/A<\\/span> <span class="(on)?">S<\\/span> <span class="(on)?">L/,'ASL').replace(/>A<\\/span> <span class="(on)?">I/,'>AI')+'</p>'}}
$('bar').style.width=t/D.end*100+'%'};document.fonts.load('40px Bagel').then(()=>document.fonts.load('700 40px Fig')).then(()=>window.ready=1)</script>""".replace('LOGO', logo).replace('FONTS', '../../../landing/fonts').replace('DATA', data))
(F / 'times.json').write_text(json.dumps({'end': END, 'stills': [round((s['t0'] + s['t1']) / 2 + (s['t1'] - s['t0']) * .3, 2) for s in shots] + [round(c['t1'] - .8, 2) for c in cards]}))
