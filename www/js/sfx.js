// Sound effects (Web Audio): recorded CC0 samples (assets/sfx, see CREDITS.txt) layered with synthesised
// body thumps, grunts and squishes, plus a small room reverb, distance volume and stereo panning.
let AC = null, master = null, dry = null, wet = null, noiseBuf = null, pinkBuf = null, volume = .8, shaper = null;

export function initAudio() {
  if (!AC) {
    try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch { return; }
    const comp = AC.createDynamicsCompressor();
    comp.threshold.value = -16; comp.knee.value = 12; comp.ratio.value = 4; comp.attack.value = .002; comp.release.value = .15;
    master = AC.createGain(); master.gain.value = volume; master.connect(comp).connect(AC.destination);
    dry = AC.createGain(); dry.connect(master);
    // reverb: a short, dark decaying-noise impulse (a big padded room)
    const len = Math.floor(AC.sampleRate * .9), ir = AC.createBuffer(2, len, AC.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch); let lp = 0;
      for (let i = 0; i < len; i++) { lp += (Math.random() * 2 - 1 - lp) * .25; d[i] = lp * Math.pow(1 - i / len, 3.2) * (i < 200 ? i / 200 : 1); }
    }
    const conv = AC.createConvolver(); conv.buffer = ir;
    wet = AC.createGain(); wet.gain.value = .22; wet.connect(conv).connect(master);
    noiseBuf = AC.createBuffer(1, AC.sampleRate, AC.sampleRate);
    pinkBuf = AC.createBuffer(1, AC.sampleRate, AC.sampleRate);
    const n = noiseBuf.getChannelData(0), p = pinkBuf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < n.length; i++) {
      const w = Math.random() * 2 - 1; n[i] = w;
      b0 = .997 * b0 + w * .029; b1 = .985 * b1 + w * .032; b2 = .95 * b2 + w * .048; p[i] = (b0 + b1 + b2) * 2.2;
    }
    shaper = AC.createWaveShaper(); const c = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) { const x = i / 1024 * 2 - 1; c[i] = Math.tanh(x * 3); }
    shaper.curve = c; const sg = AC.createGain(); sg.gain.value = .5; shaper.connect(sg).connect(dry);
  }
  if (AC.state === 'suspended') AC.resume();
  loadSamples();
}
const SAMPLES = ['impact-light-firm', 'impact-light-hard', 'impact-light-soft', 'impact-medium-firm', 'impact-medium-hard', 'impact-medium-soft',
  'impact-heavy-firm', 'impact-heavy-hard', 'impact-heavy-soft', 'impact-deep-firm', 'impact-deep-soft', 'impact-deep-hard', 'boom-hit-soft',
  'whoosh-fast-soft', 'whoosh-fast-medium', 'whoosh-fast-hard', 'whoosh-medium-hard', 'foley-fabric-touch', 'foley-fabric-slide',
  'props-splash', 'swish-soft', 'pop-large-bubble'];
const buf = {}; let loading = false;
function loadSamples() {
  if (loading) return; loading = true;
  for (const n of SAMPLES) fetch(`assets/sfx/${n}.wav`).then(r => r.arrayBuffer())
    .then(a => new Promise((ok, no) => AC.decodeAudioData(a, ok, no))).then(b => { buf[n] = b; }).catch(() => {});
}
// play a sample (or a random one of several); returns false if it is not loaded yet
function smp(names, dest, {gain = 1, rate = 1, at = 0, lp = 0} = {}) {
  const list = [].concat(names).filter(n => buf[n]); if (!list.length) return false;
  const src = AC.createBufferSource(); src.buffer = buf[list[Math.floor(Math.random() * list.length)]];
  src.playbackRate.value = rate * rnd(.93, 1.07);
  const g = AC.createGain(); g.gain.value = gain; let node = src;
  if (lp) { const f = AC.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lp; src.connect(f); node = f; }
  node.connect(g).connect(dest); src.start(AC.currentTime + at);
  return true;
}
export function setVolume(v) { volume = v; if (master) master.gain.value = v; }
const rnd = (a, b) => a + Math.random() * (b - a);

// a voice: gain (volume by distance) -> pan -> dry + reverb send
function bus(vol = 1, pan = 0, send = 1) {
  const g = AC.createGain(); g.gain.value = vol;
  let out = g;
  if (AC.createStereoPanner) { const p = AC.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); g.connect(p); out = p; }
  out.connect(dry);
  const s = AC.createGain(); s.gain.value = send; out.connect(s).connect(wet);
  setTimeout(() => { try { g.disconnect(); out.disconnect(); s.disconnect(); } catch {} }, 3000);
  return g;
}
function env(g, t, peak, attack, decay) {
  g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(.0002, peak), t + attack);
  g.gain.exponentialRampToValueAtTime(.0001, t + attack + decay);
}
function noise(t, dest, {type = 'lowpass', f = 1000, f2 = null, q = .7, peak = .5, attack = .002, decay = .1, pink = false, rate = 1}) {
  const src = AC.createBufferSource(); src.buffer = pink ? pinkBuf : noiseBuf; src.playbackRate.value = rate * rnd(.9, 1.1);
  const fl = AC.createBiquadFilter(); fl.type = type; fl.frequency.setValueAtTime(f, t); fl.Q.value = q;
  if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t + attack + decay);
  const g = AC.createGain(); env(g, t, peak, attack, decay);
  src.connect(fl).connect(g).connect(dest); src.start(t, Math.random() * .6); src.stop(t + attack + decay + .05);
}
function tone(t, dest, {f = 120, f2 = 45, type = 'sine', peak = .6, attack = .003, decay = .15}) {
  const o = AC.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f2, t + attack + decay);
  const g = AC.createGain(); env(g, t, peak, attack, decay);
  o.connect(g).connect(dest); o.start(t); o.stop(t + attack + decay + .05);
}
// a short "hff!" effort grunt: buzzy source through two vowel formants
function grunt(t, dest, {f = 150, peak = .12, decay = .14, vowel = [650, 1150]} = {}) {
  const o = AC.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(f * rnd(.9, 1.15), t); o.frequency.exponentialRampToValueAtTime(f * .7, t + decay);
  const g = AC.createGain(); env(g, t, peak, .015, decay);
  for (const [fr, q] of [[vowel[0], 6], [vowel[1], 8]]) { const b = AC.createBiquadFilter(); b.type = 'bandpass'; b.frequency.value = fr * rnd(.92, 1.08); b.Q.value = q; o.connect(b).connect(g); }
  g.connect(dest); o.start(t); o.stop(t + decay + .05);
  noise(t, dest, {type: 'bandpass', f: 1800, q: 1, peak: peak * .5, attack: .01, decay: decay * .8});    // breath
}

// a punch landing on a stuffed body: sub thump + cloth "fwump" + skin slap + a click on the very front
export function hit(power = 1, head = false, vol = 1, pan = 0) {
  if (!AC) return; const t = AC.currentTime, p = Math.min(2.5, power), k = rnd(.88, 1.12) * (head ? 1.2 : 1);
  const d = bus(vol, pan, .7 + p * .3);
  // recorded impact on top: light / medium for jabs, heavy for haymakers
  smp(p > 1.25 ? ['impact-heavy-hard', 'impact-heavy-firm'] : p > .95 ? ['impact-medium-hard', 'impact-medium-firm', 'impact-medium-soft'] : ['impact-light-firm', 'impact-light-hard', 'impact-medium-soft'],
    d, {gain: .9 + .2 * p, rate: k * .95});
  smp('foley-fabric-touch', d, {gain: .5 * p, rate: .8 * k});                                          // plush fabric
  tone(t, d, {f: 125 * k, f2: 42, peak: .45 * p, attack: .002, decay: .09 + .07 * p});
  noise(t, d, {type: 'lowpass', f: 1500 * k, f2: 220, q: 1.1, peak: .55 * p, attack: .002, decay: .08 + .05 * p, pink: true});
  noise(t, d, {type: 'bandpass', f: 2300 * k, q: 1.6, peak: (head ? .5 : .3) * p, attack: .001, decay: .022});
  noise(t, d, {type: 'highpass', f: 5000, peak: .25 * p, attack: .0005, decay: .006});
  if (head) tone(t + .005, d, {f: 600 * k, f2: 260, type: 'triangle', peak: .08 * p, decay: .06});      // hollow "bonk"
  if (p > 1.25) {                                                                                      // haymaker: weight + crunch + a tail
    smp('boom-hit-soft', d, {gain: .35 * (p - .9), rate: 1.1, lp: 2500});
    tone(t, shaper, {f: 85, f2: 30, peak: .6 * (p - .9), decay: .28});
    noise(t + .012, d, {type: 'lowpass', f: 800, f2: 90, peak: .4 * (p - 1), decay: .32, pink: true});
    noise(t + .03, d, {type: 'bandpass', f: 400, f2: 180, q: 2, peak: .12 * (p - 1), decay: .2});
  }
}
export function kick(vol = 1, pan = 0) {
  if (!AC) return; hit(1.9, false, vol, pan);
  const t = AC.currentTime, d = bus(vol, pan, 1);
  smp('impact-deep-hard', d, {gain: .7, rate: 1.15});
  tone(t, shaper, {f: 65, f2: 28, peak: .55 * vol, decay: .32});
  noise(t + .02, d, {type: 'lowpass', f: 500, f2: 80, peak: .3, decay: .25, pink: true});
}
export function whoosh(power = 1, vol = 1, pan = 0) {
  if (!AC) return; const t = AC.currentTime, d = bus(vol, pan, .5), len = .1 + .05 * power;
  if (smp(power > 1.5 ? 'whoosh-fast-hard' : power > 1 ? 'whoosh-fast-medium' : 'whoosh-fast-soft', d, {gain: .55 + .2 * power, rate: rnd(.9, 1.15)})) return;
  noise(t, d, {type: 'bandpass', f: 300, f2: 1300 + 700 * power, q: 2.2, peak: .16 * power, attack: len * .6, decay: len * .7});
  noise(t + .02, d, {type: 'bandpass', f: 600, f2: 2600, q: 3, peak: .06 * power, attack: len * .5, decay: len * .6});
}
export function swing(power = 1, vol = 1, pan = 0) {
  if (!AC) return; whoosh(power, vol, pan);
  if (power > 1.2 || Math.random() < .35) grunt(AC.currentTime, bus(vol, pan, .4), {f: power > 1.2 ? 135 : 175, peak: .07 + .04 * power, vowel: power > 1.2 ? [600, 1000] : [700, 1250]});
}
export function throwIt(power = 1, vol = 1, pan = 0) {
  if (!AC) return; const t = AC.currentTime, d = bus(vol, pan, .6);
  grunt(t, d, {f: 125, peak: .16, decay: .2, vowel: [580, 950]});
  if (smp('whoosh-medium-hard', d, {gain: .8, rate: 1 + .1 * power})) return;
  noise(t + .04, d, {type: 'bandpass', f: 250, f2: 2200 + 400 * power, q: 1.8, peak: .2, attack: .12, decay: .22});
}
export function jump(vol = 1) {
  if (!AC) return; const t = AC.currentTime, d = bus(vol, 0, .3);
  noise(t, d, {type: 'lowpass', f: 400, f2: 150, peak: .2, decay: .06, pink: true});
  smp('swish-soft', d, {gain: .35, rate: 1.1});
  grunt(t, d, {f: 210, peak: .05, decay: .09, vowel: [750, 1300]});
}
export function grab(vol = 1) {
  if (!AC) return; const t = AC.currentTime, d = bus(vol, 0, .2);
  if (smp('foley-fabric-touch', d, {gain: 1.1, rate: 1.05})) { tone(t, d, {f: 180, f2: 110, peak: .1, decay: .05}); return; }
  noise(t, d, {type: 'bandpass', f: 1400, f2: 3000, q: 1.5, peak: .14, attack: .004, decay: .05});        // fabric "fsht"
  noise(t + .035, d, {type: 'bandpass', f: 3200, f2: 1800, q: 2, peak: .07, attack: .003, decay: .07});
  tone(t, d, {f: 180, f2: 110, peak: .12, decay: .05});                                                  // squeeze
}
// soft plush footfalls
export function step(pow = .5, vol = 1, pan = 0) {
  if (!AC) return; const t = AC.currentTime, d = bus(vol * (.35 + pow * .5), pan, .15), k = rnd(.85, 1.2);
  smp('foley-fabric-touch', d, {gain: .35, rate: .55 * k, lp: 1800});
  noise(t, d, {type: 'lowpass', f: 380 * k, f2: 120, q: 1.2, peak: .35, attack: .004, decay: .05 + pow * .03, pink: true});
  tone(t, d, {f: 95 * k, f2: 55, peak: .18, decay: .05});
  noise(t + .01, d, {type: 'bandpass', f: 2400 * k, q: 2, peak: .03, decay: .03});                        // a little scuff
}
export function thud(power = 1, vol = 1, pan = 0) {
  if (!AC) return; const t = AC.currentTime, p = Math.min(2, power), d = bus(vol, pan, .6 + p * .3);
  smp(p > 1.2 ? ['impact-deep-hard', 'impact-deep-firm'] : ['impact-deep-soft', 'impact-heavy-soft'], d, {gain: .45 + .3 * p, rate: rnd(.95, 1.1)});
  tone(t, d, {f: 95, f2: 36, peak: .5 * p, decay: .16 + .08 * p});
  noise(t, d, {type: 'lowpass', f: 900, f2: 120, peak: .4 * p, decay: .14 + .06 * p, pink: true});
  noise(t + .015, d, {type: 'bandpass', f: 1600, q: 1.2, peak: .08 * p, decay: .05});
  if (p > 1.2) tone(t, shaper, {f: 60, f2: 28, peak: .35 * (p - 1), decay: .3});
}
export function splash(lava = false, vol = 1) {
  if (!AC) return; const t = AC.currentTime, d = bus(vol, 0, 1);
  smp('props-splash', d, {gain: 1.2, rate: lava ? .6 : .85, lp: lava ? 1500 : 0});
  noise(t, d, {type: 'lowpass', f: lava ? 1200 : 5000, f2: 300, peak: .5, attack: .008, decay: .55});
  noise(t + .04, d, {type: 'bandpass', f: lava ? 300 : 1400, f2: 220, q: .8, peak: .3, attack: .03, decay: .8});
  for (let i = 0; i < 6; i++) tone(t + .08 + Math.random() * .4, d, lava ? {f: rnd(50, 90), f2: 40, type: 'sine', peak: .12, decay: .12}
    : {f: rnd(500, 1300), f2: rnd(1400, 2400), type: 'sine', peak: .05, decay: .05});               // bubbles / sizzles
  if (lava) noise(t + .1, d, {type: 'highpass', f: 3000, peak: .12, attack: .1, decay: 1.2});
}
export function ko() {
  if (!AC) return; const t = AC.currentTime, d = bus(1, 0, .8);
  for (let i = 0; i < 4; i++) tone(t + .1 + i * .1, d, {f: 1500 - i * 150, f2: 1350 - i * 150, type: 'sine', peak: .06, decay: .08});   // little birds
  tone(t, d, {f: 440, f2: 110, type: 'triangle', peak: .16, decay: .4});
  smp('impact-deep-soft', d, {gain: .6});
  grunt(t, d, {f: 160, peak: .09, decay: .35, vowel: [500, 900]});                                     // "ooof"
}
export function blip(f = 660, f2 = 990, type = 'triangle', vol = .08, delay = 0) {
  if (!AC) return; const t = AC.currentTime + delay; tone(t, bus(1, 0, .2), {f, f2, type, peak: vol, attack: .005, decay: .15});
}
export function climb() { if (!AC) return; const d = bus(1, 0, .2); if (!smp('foley-fabric-slide', d, {gain: 1})) thud(.5); }
export function pop() { if (!AC) return; smp('pop-large-bubble', bus(1, 0, .3), {gain: .7}); }
