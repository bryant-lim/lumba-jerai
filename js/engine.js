// Engine sound: a small model of a 1.3-litre four-cylinder, rendered once into loops at eight engine speeds,
// on and off the throttle, then played back locked to crank angle.
//   channel 0: exhaust. Valve-opening pressure pulses -> unequal manifold runners -> two reflecting pipe sections -> silencer -> tailpipe flow noise.
//   channel 1: engine bay. Intake suction pulses through runner and airbox resonance, combustion ringing the block, valves closing.
// The pipe and block resonances stay at fixed frequencies while the pulses speed up. That is what makes revs sound like an engine and not a sliding tone.
const rnd = seed => () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
export const GRID = [820, 1150, 1600, 2200, 2950, 3850, 4950, 6250];
const biquad = (type, f, q, fs) => { const w = 2 * Math.PI * Math.min(f, fs * .45) / fs, c = Math.cos(w), a = Math.sin(w) / (2 * q), n = 1 / (1 + a); let b0, b1, b2; if (type === 'lp') { b1 = 1 - c; b0 = b2 = b1 / 2; } else if (type === 'hp') { b1 = -1 - c; b0 = b2 = (1 + c) / 2; } else { b0 = a; b1 = 0; b2 = -a; } const a1 = -2 * c * n, a2 = (1 - a) * n; b0 *= n; b1 *= n; b2 *= n; let x1 = 0, x2 = 0, y1 = 0, y2 = 0; return x => { const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; return y; }; };
const pipe = (ms, r, lp, fs) => { const n = Math.max(1, Math.round(ms * fs / 1000)), b = new Float32Array(n), k = 1 - Math.exp(-2 * Math.PI * lp / fs); let i = 0, s = 0; return x => { s += (b[i] - s) * k; const y = x - r * s; b[i] = y; i = (i + 1) % n; return y; }; }; // open end: the reflected wave comes back inverted and duller
export function renderLoop(rpm0, load, fs = 32000, sec = 1.3) {
  const cyc = Math.max(8, Math.round(sec * rpm0 / 120)), len = Math.round(cyc * 120 / rpm0 * fs), rpm = cyc * 120 * fs / len, spc = len / cyc, deg = spc / 720, R = rnd(rpm0 * 2 + load * 977 | 0), hi = rpm0 / 6000;
  const ex = new Float32Array(len), fl = new Float32Array(len), inn = new Float32Array(len), kn = new Float32Array(len), vt = new Float32Array(len), ns = new Float32Array(len); for (let i = 0; i < len; i++) ns[i] = R() * 2 - 1;
  const add = (b, at, n, f) => { for (let i = 0, j = Math.ceil(at), o = j - at; i < n; i++) b[((j + i) % len + len) % len] += f(i + o); };
  const amp = [1, .80, 1.12, .90], run = [.55, 1.25, .85, 1.6], loose = load ? .07 : .22; // firing order 1-3-4-2, slightly different cylinders, looser combustion off the throttle
  for (let m = 0; m < cyc; m++) for (let k = 0; k < 4; k++) {
    const fire = (m * 720 + k * 180 + (R() - .5) * (load ? 1.2 : 3)) * deg, a = amp[k] * (1 + (R() - .5) * 2 * loose), ev = fire + 128 * deg + run[k] * fs / 1000;
    const rise = Math.max(8 * deg, fs * .00022), dec = 34 * deg; add(ex, ev, Math.ceil(230 * deg), i => a * ((1 - Math.exp(-i / rise)) * Math.exp(-i / dec) * (load ? 1 : .42) + (i < 200 * deg ? Math.sin(Math.PI * i / (200 * deg)) * (load ? .16 : .13) : 0)));
    add(fl, ev, Math.ceil(220 * deg), i => a * (Math.exp(-i / (50 * deg)) * (1 - Math.exp(-i / rise)) + .25 * Math.sin(Math.PI * Math.min(1, i / (220 * deg)))));
    add(inn, fire + (372 + 4 * k) * deg, Math.ceil(205 * deg), i => { const u = i / (205 * deg); return u >= 1 ? 0 : -a * Math.sin(Math.PI * u) ** 1.5 * (1 + .35 * Math.sin(Math.PI * 3 * u)); });
    const kl = fs * .00035; add(kn, fire + 9 * deg, Math.ceil(kl * 7), i => a * (load ? 1 : .35) * Math.exp(-i / kl) * (i < 1 ? i : 1));
    for (const [d, g] of [[586, 1], [366, .8]]) { const g2 = g * (.75 + R() * .5); add(vt, fire + d * deg, 5, i => g2 * (i < 2 ? 1 : -.6)); }
  }
  const E = new Float32Array(len), M = new Float32Array(len), F = (...a) => biquad(...a, fs);
  const p1 = pipe(5.1, .55, 1500, fs), p2 = pipe(8.7, .38, 900, fs), p3 = pipe(2.6, .34, 2600, fs), lo = F('lp', load ? 620 + 500 * hi : 430, .75), lo2 = F('lp', load ? 1500 + 900 * hi : 1000, .7), body = F('bp', 148, 1.6), dc = F('hp', 24, .7), nb = F('bp', 820 + 700 * hi, .55), nl = F('lp', 3600, .7), nd = F('hp', 38, .7);
  const ir = F('bp', 232, 2.6), ab = F('bp', 104, 2.2), i3 = F('bp', 465, 3.2), il = F('lp', 900, .7), inz = F('bp', 1250, .7), b1 = F('bp', 910, 9), b2 = F('bp', 1480, 12), b3 = F('bp', 2350, 14), v1 = F('bp', 3900, 7), v2 = F('bp', 5600, 8), rush = F('bp', 1900, .5), mdc = F('hp', 45, .7);
  for (let pass = 0; pass < 2; pass++) for (let i = pass ? 0 : Math.max(0, len - fs * .3 | 0); i < len; i++) { // a run-up over the tail first, so the filters are settled and the loop has no seam
    let x = nd(ex[i]); x = p3(x); x = x + .22 * x * Math.abs(x); x = p2(p1(x)); const thrash = nl(nb(ns[i])) * fl[i] * (load ? .55 + 1.1 * hi : .16 + .3 * hi), y = dc(lo(x) + .28 * lo2(x) + .7 * body(x) + thrash * .5); E[i] = y;
    const q = inn[i], s = (ir(q) * 1.5 + ab(q) * 1.1 + i3(q) * .7 + il(q) * .12) * (load ? 1.25 : .3) + inz(ns[(i * 7 + 13) % len]) * -q * (load ? .30 : .07), k = kn[i]; M[i] = mdc(s + (b1(k) * 1.5 + b2(k) * 1.2 + b3(k) * .8) * 1.6 + (v1(vt[i]) + .6 * v2(vt[i])) * (.55 + .5 * hi) + rush(ns[(i * 3 + 5) % len]) * (.05 + .20 * hi));
  }
  for (const b of [E, M]) { let s = 0; for (let i = 0; i < len; i++) s += b[i] * b[i]; const g = .16 / Math.sqrt(s / len || 1); for (let i = 0; i < len; i++) b[i] *= g; }
  return { rpm, len, ex: E, bay: M };
}
let bank; // rendered during loading, a loop at a time, so starting the sound never stalls the game
export const prepare = async wait => { if (bank) return; const b = []; for (const r of GRID) for (const l of [0, 1]) { b.push(renderLoop(r, l)); if (wait) await wait(); } bank ||= b; };
export class Engine {
  constructor(c, out) {
    bank ||= GRID.flatMap(r => [renderLoop(r, 0), renderLoop(r, 1)]);
    this.c = c; const n = c.currentTime, G = v => { const g = c.createGain(); g.gain.value = v; return g; }, B = (t, f, q, g) => { const b = c.createBiquadFilter(); b.type = t; b.frequency.value = f; b.Q.value = q; if (g) b.gain.value = g; return b; }; this.rpm = 850; this.load = 0; this.v = []; const sum = c.createGain(); sum.channelCount = 2; sum.channelCountMode = 'explicit'; const sp = c.createChannelSplitter(2); sum.connect(sp);
    const t0 = n + .06; GRID.forEach((r, i) => [0, 1].forEach(l => { const L = bank[i * 2 + l], b = c.createBuffer(2, L.len, 32000); b.copyToChannel(L.ex, 0); b.copyToChannel(L.bay, 1); const s = c.createBufferSource(); s.buffer = b; s.loop = true; s.playbackRate.value = 850 / L.rpm; const g = G(0); s.connect(g).connect(sum); s.start(t0); this.v.push({ i, l, r: L.rpm, p: s.playbackRate, g: g.gain }); }));
    // outside: exhaust and engine bay in open air with a short bounce off road and trees; inside: firewall, floor and a booming cabin
    const ex = this.ex = G(0), bay = this.bay = G(0), exI = this.exI = G(0), bayI = this.bayI = G(0), air = this.air = B('lowpass', 9000, .5); sp.connect(ex, 0); sp.connect(bay, 1); sp.connect(exI, 0); sp.connect(bayI, 1); ex.connect(air); bay.connect(air); air.connect(out);
    const ir = (d, k, lp, pre) => { const b = c.createBuffer(2, d * c.sampleRate | 0, c.sampleRate), R = rnd(5); for (let ch = 0; ch < 2; ch++) { const a = b.getChannelData(ch); let s = 0; for (let i = pre * c.sampleRate | 0; i < a.length; i++) { s += ((R() * 2 - 1) * (R() < .25 ? 1.6 : .4) - s) * lp; a[i] = s * Math.exp(-i / c.sampleRate / k); } } const q = c.createConvolver(); q.buffer = b; return q; };
    const rv = ir(.42, .085, .35, .006), rg = G(.55); air.connect(rv).connect(rg).connect(out); const cl = B('lowpass', 520, .6), boom = B('peaking', 92, 1.3, 7), wall = B('lowpass', 1250, .5), dash = B('peaking', 310, 1, 4), cv = ir(.07, .014, .5, .001), cg = G(.7), mix = G(1); exI.connect(cl).connect(boom).connect(mix); bayI.connect(wall).connect(dash).connect(mix); mix.connect(out); mix.connect(cv).connect(cg).connect(out);
  }
  update(dt, s) { // s: rpm, thr, inside, rear (1 behind the car, -1 ahead), dist, mute
    const n = this.c.currentTime, S = (p, v, k) => p.setTargetAtTime(v, n, k), r = Math.min(6700, Math.max(700, s.rpm)), up = s.thr > this.load; this.load += (s.thr - this.load) * (1 - Math.exp(-dt * (up ? 16 : 11))); const L = Math.min(1, this.load * 1.15); let a = 0; while (a < GRID.length - 2 && r > GRID[a + 1]) a++; const f = Math.min(1, Math.max(0, Math.log(r / GRID[a]) / Math.log(GRID[a + 1] / GRID[a]))), q = r / 6500, lev = [.30 + .34 * q, .46 + .85 * q ** 1.15];
    for (const v of this.v) { S(v.p, r / v.r, .03); const w = v.i === a ? 1 - f : v.i === a + 1 ? f : 0; S(v.g, w * (v.l ? L : 1 - L) * lev[v.l], .03); }
    const m = s.mute ? 0 : 1, d = 1 / (1 + Math.max(0, s.dist - 6) * .09), re = .5 + .5 * s.rear, o = s.inside ? 0 : m * d; S(this.ex.gain, o * (.42 + .50 * re), .08); S(this.bay.gain, o * (.52 - .30 * re), .08); S(this.exI.gain, s.inside ? m * .62 : 0, .08); S(this.bayI.gain, s.inside ? m * .72 : 0, .08); S(this.air.frequency, 9000 / (1 + Math.max(0, s.dist - 6) * .05), .1);
  }
}
