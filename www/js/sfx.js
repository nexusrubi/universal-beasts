// Synthesised sound effects (Web Audio): punchy layered impacts, whooshes and thuds.
// Every sound is built at runtime from noise + oscillators + filters, so there are no audio files to license.
let AC = null, master = null, comp = null, noiseBuf = null, volume = .8;

export function initAudio() {
  if (!AC) {
    try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch { return; }
    comp = AC.createDynamicsCompressor(); comp.threshold.value = -14; comp.knee.value = 10; comp.ratio.value = 5;
    master = AC.createGain(); master.gain.value = volume; master.connect(comp).connect(AC.destination);
    noiseBuf = AC.createBuffer(1, AC.sampleRate, AC.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (AC.state === 'suspended') AC.resume();
}
export function setVolume(v) { volume = v; if (master) master.gain.value = v; }
const rnd = (a, b) => a + Math.random() * (b - a);

function env(g, t, peak, attack, decay) {
  g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(.0001, t + attack + decay);
}
function noise(t, {type = 'lowpass', f = 1000, f2 = null, q = .7, peak = .5, attack = .002, decay = .1, dest = master}) {
  const src = AC.createBufferSource(); src.buffer = noiseBuf; src.playbackRate.value = rnd(.85, 1.15);
  const fl = AC.createBiquadFilter(); fl.type = type; fl.frequency.setValueAtTime(f, t); fl.Q.value = q;
  if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t + attack + decay);
  const g = AC.createGain(); env(g, t, peak, attack, decay);
  src.connect(fl).connect(g).connect(dest); src.start(t, Math.random() * .5); src.stop(t + attack + decay + .05);
}
function tone(t, {f = 120, f2 = 45, type = 'sine', peak = .6, attack = .003, decay = .15, dest = master}) {
  const o = AC.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f2, t + attack + decay);
  const g = AC.createGain(); env(g, t, peak, attack, decay);
  o.connect(g).connect(dest); o.start(t); o.stop(t + attack + decay + .05);
}
let drive = null;
function crunch() {                 // soft-clip bus for heavy hits
  if (drive) return drive;
  const ws = AC.createWaveShaper(), n = 1024, c = new Float32Array(n);
  for (let i = 0; i < n; i++) { const x = i / n * 2 - 1; c[i] = Math.tanh(x * 3.2); }
  ws.curve = c; const g = AC.createGain(); g.gain.value = .55; ws.connect(g).connect(master); return (drive = ws);
}

// a punch landing on a stuffed body: low thump + fabric "fwump" + a sharp slap transient
export function hit(power = 1, head = false) {
  if (!AC) return; const t = AC.currentTime, p = Math.min(2.5, power), pitch = rnd(.9, 1.1) * (head ? 1.25 : 1);
  tone(t, {f: 150 * pitch, f2: 48, peak: .55 * p, decay: .11 + .06 * p});                                         // body thump
  noise(t, {type: 'lowpass', f: 2200 * pitch, f2: 300, peak: .5 * p, decay: .09 + .04 * p});                     // fabric impact
  noise(t, {type: 'bandpass', f: 3200 * pitch, q: 1.2, peak: (head ? .45 : .25) * p, decay: .025});               // slap transient
  if (p > 1.3) {                                                                                                     // haymaker: extra weight + crunch
    tone(t, {f: 90, f2: 32, peak: .5 * (p - 1), decay: .25, dest: crunch()});
    noise(t + .01, {type: 'lowpass', f: 900, f2: 120, peak: .35 * (p - 1), decay: .3});
  }
}
export function kick(power = 1.5) { if (!AC) return; hit(power, false); const t = AC.currentTime; tone(t, {f: 70, f2: 30, peak: .5, decay: .3, dest: crunch()}); }
export function whoosh(power = 1) {
  if (!AC) return; const t = AC.currentTime;
  noise(t, {type: 'bandpass', f: 380, f2: 1600 + 600 * power, q: 1.4, peak: .14 * power, attack: .05, decay: .12});
}
export function jump() { if (!AC) return; const t = AC.currentTime; noise(t, {type: 'bandpass', f: 600, f2: 1400, q: 1, peak: .08, attack: .02, decay: .1}); tone(t, {f: 220, f2: 380, type: 'triangle', peak: .05, decay: .12}); }
export function grab() { if (!AC) return; const t = AC.currentTime; noise(t, {type: 'bandpass', f: 1800, q: 2, peak: .12, decay: .06}); noise(t + .03, {type: 'highpass', f: 2500, peak: .05, decay: .05}); }
export function thud(power = 1) { if (!AC) return; const t = AC.currentTime; tone(t, {f: 90, f2: 40, peak: .4 * power, decay: .18}); noise(t, {type: 'lowpass', f: 700, f2: 150, peak: .3 * power, decay: .15}); }
export function splash(lava = false) {
  if (!AC) return; const t = AC.currentTime;
  noise(t, {type: 'lowpass', f: lava ? 1200 : 4000, f2: 300, peak: .45, attack: .01, decay: .6});
  noise(t + .05, {type: 'bandpass', f: lava ? 300 : 1200, f2: 200, q: .8, peak: .25, attack: .03, decay: .8});
  if (lava) tone(t, {f: 60, f2: 30, type: 'sawtooth', peak: .12, decay: .7});
}
export function ko() {
  if (!AC) return; const t = AC.currentTime;
  for (let i = 0; i < 3; i++) tone(t + .08 + i * .11, {f: 1400 - i * 180, f2: 1250 - i * 180, type: 'sine', peak: .07, decay: .09});   // little birds
  tone(t, {f: 420, f2: 120, type: 'triangle', peak: .15, decay: .35});
}
export function blip(f = 660, f2 = 990, type = 'triangle', vol = .08, delay = 0) {
  if (!AC) return; const t = AC.currentTime + delay; tone(t, {f, f2, type, peak: vol, attack: .005, decay: .15});
}
