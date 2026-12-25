// Insane mode of Self Drive: drifts by planning ahead. Each step it tries a few dozen steering, power and handbrake plans on a copy of the
// car's own physics about a second into the future, and blends the ones that slide through the bend while keeping to the lane.
import { clamp, lerp, smooth, wrapPi, rng } from './util.js';
import { SPEC } from './physics.js';
export const D = { B: .42, k0: .001, k1: .004, N: 84, H: 32, dt: .036, wB: 60, wE: 1.5, wV: .10, wK: 200, wC: 12, sS: .34, sU: .45, T: 6, pre: .15, mg: .25, tyre: 1.6, wO: 12, sl: 3, wA: 30, F: 12 };
const G = 9.81, KS = 5, KU = 4;
// Racing line over the whole road: the smoothest curve that keeps a sliding car inside both kerbs. Offsets are metres left of the centre, uphill.
export function racingLine(R, half = 1.85) {
  const n = R.n, E = new Float64Array(n), X = R.X, Z = R.Z, NX = R.TZ, NZ = R.TX, px = i => X[i] + NX[i] * E[i], pz = i => Z[i] - NZ[i] * E[i];
  for (const [st, it] of [[12, 160], [6, 160], [3, 200], [2, 120], [1, 60]]) for (let q = 0; q < it; q++) for (let j = 2 * st; j < n - 2 * st; j++) { const i = q & 1 ? n - 1 - j : j, a = i - 2 * st, b = i - st, c = i + st, d = i + 2 * st, dx = (px(a) + px(d) - 4 * (px(b) + px(c))) / 6 + px(i), dz = (pz(a) + pz(d) - 4 * (pz(b) + pz(c))) / 6 + pz(i); E[i] = clamp(E[i] - .9 * (dx * NX[i] - dz * NZ[i]), -(R.WR[i] - half), R.WL[i] - half); }
  const K = new Float64Array(n); for (let i = 3; i < n - 3; i++) { const ax = px(i) - px(i - 3), az = pz(i) - pz(i - 3), bx = px(i + 3) - px(i), bz = pz(i + 3) - pz(i); K[i] = Math.atan2(ax * bz - az * bx, ax * bx + az * bz) / ((Math.hypot(ax, az) + Math.hypot(bx, bz)) / 2); }
  return { E, K };
}
export class Slider {
  constructor(road) { this.road = road; this.o = {}; this.r = rng(5); this.S = new Float64Array(KS); this.U = new Float64Array(KU); this.n = 0; const M = 128; for (const k of ['kp', 'bt', 'vp', 'lo', 'hi', 'gr', 'bk', 'el', 'kl']) this[k] = new Float64Array(M); this.cs = new Float64Array(D.N * (KS + KU)); this.co = new Float64Array(D.N); }
  reset() { this.S.fill(0); this.U.fill(.2); }
  // road ahead on a 1.5 m grid, seen from the driver: left is positive
  look(v, dir, vT, ayMax, bMax, o) {
    const R = this.road, n = this.n = Math.min(100, Math.max(34, Math.ceil(v.vx * 2.2 / 1.5) + 24)), q = this.o; for (let i = 0; i < n; i++) { const s = clamp(v.s + dir * (i - 6) * 1.5, 0, R.len); R.at(s, q); this.kp[i] = -q.k * dir; this.gr[i] = q.g * dir; this.bk[i] = q.b * dir; this.hi[i] = (dir > 0 ? q.wl : q.wr) - D.mg; this.lo[i] = -((dir > 0 ? q.wr : q.wl) - D.mg); const f = s / R.step, a = Math.min(R.n - 2, f | 0), w = f - a, L = o.line; this.el[i] = L ? dir * lerp(L.E[a], L.E[a + 1], w) : o.lane; this.kl[i] = L ? -lerp(L.K[a], L.K[a + 1], w) * dir : this.kp[i]; }
    for (let i = 0; i < n; i++) { let k = 0, c = 0; for (let j = -4; j <= 6; j++) { const a = clamp(i + j, 0, n - 1); k += this.kp[a]; c++; } k /= c; this.bt[i] = -Math.sign(k) * D.B * o.slide * smooth(D.k0, D.k1, Math.abs(k)); }
    this.vp[n - 1] = vT + 4; for (let i = n - 1; i >= 0; i--) { const vm = Math.sqrt(ayMax / Math.max(Math.abs(this.kl[i]), 1e-4)); this.vp[i] = Math.min(o.vMax, vm, i < n - 1 ? Math.sqrt(this.vp[i + 1] ** 2 + 2 * bMax * 1.5) : 99); } for (let i = 0; i < n; i++) this.vp[i] = Math.min(this.vp[i], vT + (o.keep ? 0 : D.sl));
  }
  roll(v, st, i0, S, si, U, ui, hb, o) { // cost of one plan
    let { vx, vy, r, e, psi, de, ax } = st, x = 6, c = 0; const m = SPEC.mass, h = D.dt, lf = SPEC.wb * (1 - SPEC.front), lr = SPEC.wb * SPEC.front, H = D.H, mu0 = o.mu, n = this.n, P = st.P;
    for (let t = 0; t < H; t++) {
      const cp0 = Math.cos(psi), sn0 = Math.sin(psi), f = t / (H - 1), a = f * (KS - 1), ai = Math.min(KS - 2, a | 0), b = f * (KU - 1), bi = Math.min(KU - 2, b | 0), sw = S[si + ai] + (S[si + ai + 1] - S[si + ai]) * (a - ai), u = U[ui + bi] + (U[ui + bi + 1] - U[ui + bi]) * (b - bi), lk = hb > t; de += clamp(clamp(sw, -.92, .92) - de, -KR * h, KR * h);
      const j = clamp(x, 0, n - 1.01), i = j | 0, w = j - i, k = this.kp[i] + (this.kp[i + 1] - this.kp[i]) * w, g = cp0 * this.gr[i] + sn0 * this.bk[i], gl = cp0 * this.bk[i] - sn0 * this.gr[i], sp = Math.max(vx, 1.2), W = m * G, dW = m * ax * SPEC.cgH / SPEC.wb + W * g * SPEC.cgH / SPEC.wb, Nf = clamp(W * SPEC.front - dW, 300, W * .95), Nr = W - Nf, cF = mu0 * (1 - .000011 * (Nf - 5000)) * 1.22 * Nf, cR = mu0 * (1 - .000011 * (Nr - 4000)) * .84 * Nr;
      let Ff = 0, Fr = 0; if (u >= 0) Fr = u * Math.min(st.Fm, P / sp); else { Ff = u * W * 1.05 * .68; Fr = u * W * 1.05 * .32; } if (lk) Fr = -cR * .78; Ff = Math.max(Ff, -cF * .96); if (Math.abs(Fr) > cR * .97) Fr = Math.sign(Fr) * cR * (lk ? .8 : .9);
      const af = Math.atan((vy + lf * r) / sp) - de, ar = Math.atan((vy - lr * r) / sp), Yf = -cF * Math.sin(1.42 * Math.atan(9.2 * af)) * Math.sqrt(Math.max(.06, 1 - (Ff / cF) ** 2)), Yr = -cR * Math.sin(1.40 * Math.atan(9.5 * ar)) * Math.sqrt(Math.max(.30, 1 - (Fr / cR) ** 2)) * (lk ? .42 : 1), cd = Math.cos(de), sd = Math.sin(de);
      const Fx = Ff * cd + Fr - Yf * sd - .37 * vx * vx - 130 - W * g, Fy = Yf * cd + Yr + Ff * sd - W * gl; let Mz = lf * (Yf * cd + Ff * sd) - lr * Yr - r * 1700; const be = Math.atan2(vy, Math.max(vx, .5)), ex = Math.abs(be) - .5; if (ex > 0) { Mz += Math.sign(be) * Math.min(ex * 5200, 5200); if (r * be < 0) Mz -= r * 2600 * Math.min(1, ex * 4); }
      ax += (Fx / m - ax) * .6; vx = Math.max(.5, vx + (Fx / m + r * vy) * h); r += Mz / SPEC.Iz * h; vy += (Fy / m - r * vx) * h; const cp = Math.cos(psi), sn = Math.sin(psi), sd1 = (vx * cp - vy * sn) / Math.max(.4, 1 - k * e); x += sd1 * h / 1.5; e += (vx * sn + vy * cp) * h; psi += (r - k * sd1) * h;
      const bt = this.bt[Math.min(n - 1, i + (vx * D.pre / 1.5 | 0))], hw = .78 * Math.abs(cp) + 2.05 * Math.abs(sn), eT = this.el[i], d = e - eT, over = Math.max(0, e + hw - this.hi[i]), cross = Math.max(0, o.edge - (e - hw)), low = Math.max(0, this.lo[i] - (e - hw)), dv = vx - this.vp[i];
      c += D.wE * d * d + D.wB * (be - bt) ** 2 + (dv > 0 ? D.wV * (o.keep ? 14 : D.wO) : D.wV) * dv * dv + D.wK * (over * over + low * low + (over > 0 || low > 0 ? .06 : 0)) + o.wC * cross * cross; const sat = Math.abs(af) - .22; if (sat > 0 && vx > 5) c += D.wA * sat * sat; const wide = Math.abs(be) - .58; if (wide > 0) c += 160 * wide * wide; if (lk) c += .25;
    }
    return c + 6 * psi * psi * (Math.abs(this.bt[Math.min(n - 1, x | 0)]) < .1 ? 1 : 0);
  }
  drive(dt, v, dir, o) { // o: vT, vMax, ay, b, slide 0–1, lane (m left of centre), edge, wC, mu
    this.look(v, dir, o.vT, o.ay, o.b, o); const q = this.road.at(v.s, this.o), S = v.sen, N = D.N, K = KS + KU, cs = this.cs, co = this.co, r = this.r, sh = dt / (D.dt * (D.H - 1));
    const st = { vx: v.vx, vy: v.vy, r: v.r, e: -v.d * dir, psi: wrapPi(v.yaw - Math.atan2(q.tx * dir, q.tz * dir)), de: v.steer, ax: v.ax, Fm: S.Fmax, P: S.Fmax * Math.max(v.vx, 6) };
    for (let i = 0; i < KS - 1; i++) this.S[i] += (this.S[i + 1] - this.S[i]) * sh * (KS - 1); for (let i = 0; i < KU - 1; i++) this.U[i] += (this.U[i + 1] - this.U[i]) * sh * (KU - 1);
    let best = 1e9, bi = 0; const nr = () => (r() + r() + r() - 1.5) * 1.15;
    for (let k = 0; k < N; k++) { const a = k * K, z = k ? 1 : 0, w = k % 4 === 1 ? .3 : 1, all = nr() * z * w; for (let i = 0; i < KS; i++) cs[a + i] = clamp(this.S[i] + (all * .6 + nr() * z * w * .8) * D.sS, -.92, .92); const au = nr() * z * w; for (let i = 0; i < KU; i++) cs[a + KS + i] = clamp(this.U[i] + (au * .7 + nr() * z * w * .7) * D.sU, -1, 1); 
      if (k > N - 1 - D.F) { // fresh ideas, unrelated to the current plan: wheels along the direction of travel, plus a spread of steering and power, so it can leave a dead end such as full lock
        const j = N - 1 - k, d0 = Math.atan2(v.vy + SPEC.wb * (1 - SPEC.front) * v.r, Math.max(2, v.vx)) + [-.16, -.05, .05, .16][j % 4], d1 = clamp(this.kp[Math.min(this.n - 1, 6 + (v.vx * .5 / 1.5 | 0))] * 2.4, -.5, .5), p = [.45, 0, -.35][j / 4 | 0]; for (let i = 0; i < KS; i++) cs[a + i] = clamp(lerp(d0, d1, i / (KS - 1) * .6), -.92, .92); for (let i = 0; i < KU; i++) cs[a + KS + i] = lerp(p, .25, i / (KU - 1)); }
      const hb = k % 5 === 2 && k <= N - 1 - D.F ? 3 + (k % 3) * 3 : 0; co[k] = this.roll(v, st, 0, cs, a, cs, a + KS, hb, o); if (!(co[k] < 1e9)) co[k] = 1e9; if (co[k] < best) { best = co[k]; bi = k; } }
    let W = 0; const T = D.T * (1 + best * .02), A = this.A ||= new Float64Array(K); A.fill(0); for (let k = 0; k < N; k++) { const w = Math.exp(-(co[k] - best) / T); W += w; for (let i = 0; i < K; i++) A[i] += w * cs[k * K + i]; } for (let i = 0; i < KS; i++) this.S[i] = A[i] / W; for (let i = 0; i < KU; i++) this.U[i] = A[KS + i] / W;
    const u = this.U[0], F = this.S[0] + (this.S[1] - this.S[0]) * .25; this.cost = best; return { raw: true, steer: clamp(F / .92, -1, 1), thr: u > 0 ? u : 0, brk: u < -.03 ? -u : 0, hb: bi % 5 === 2 && bi <= N - 1 - D.F };
  }
}
const KR = 5;
