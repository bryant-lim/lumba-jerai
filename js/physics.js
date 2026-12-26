// Vehicle dynamics. A single-track (bicycle) model with load transfer, slip-curve
// tyres sharing one friction circle, a 1.3 L torque curve through a 4-speed
// automatic, real gradient and camber forces, and contact with the kerb line.
import { clamp, lerp, smooth, damp } from './util.js';
import { FA, RA, WR, TRACK } from './car.js';
export const SPEC = { mass: 1010, wb: FA - RA, cgH: .53, front: .61, Iz: 1420, CdA: .63, crr: .013, peakNm: 121, peakKW: 70 };
const TQ = [[0, 0], [700, 62], [1000, 82], [2000, 104], [3000, 114], [4000, 121], [5000, 118], [6000, 111], [6400, 100], [6800, 40], [7200, 0]];  // peaks match the published 121 Nm / 70 kW
const GEARS = [2.731, 1.526, 1.0, .696], REV = 2.29, FINAL = 4.03, RED = 6500;   // typical 4-speed ratios; Perodua does not publish them
const torque = r => { for (let i = 1; i < TQ.length; i++) if (r < TQ[i][0]) { const a = TQ[i - 1], b = TQ[i]; return lerp(a[1], b[1], (r - a[0]) / (b[0] - a[0])); } return 0; };
const g = 9.81;
// Drift assist for people (cfg.ez). A slide starts on purpose only: steering held hard over, or the handbrake. The steering then sets
// how far the tail hangs out, the car counter-steers by itself, and letting go of the steering straightens it.
export const EZ = { mu: 1.06, grip: 1.03, slide: .90, power: 2.25, drive: .72, front: .42, ease: .4, on: 4.1, off: 6.5, extra: .12, lo: .50, hi: .97, g0: 1, g1: 2.6, gk: 1, angle: .36, hb: .20, bd: 5, kb: 3.5, kr: 8, max: 17, look: .9, edge: 1.8, guard: .8 };
export class Vehicle {
  constructor(road) { this.road = road; this.o = {}; this.reset(20, -1.6, 1); }
  reset(s, d, dir = 1) {
    const p = this.road.at(s, this.o); this.x = p.x - p.tz * d; this.z = p.z + p.tx * d; this.yaw = Math.atan2(p.tx * dir, p.tz * dir); this.vx = this.vy = this.r = 0; this.s = s; this.d = d; this.dir = dir; this.steer = 0; this.rpm = 850; this.gear = 1; this.rev = false; this.shiftT = 0; this.ax = this.ay = 0; this.pitch = this.roll = this.vp = this.vr = 0; this.wf = this.wr = 0; this.slipF = this.slipR = 0; this.spin = 0; this.hit = 0; this.scrape = 0; this.dyn = { p: 0, r: 0, dp: 0, dr: 0, h: 0, dh: 0 }; this.y = this.road.height(s, d); this.beta = 0; this.thr = 0; this.brk = 0; this.u = this.bt = this.dz = this.kick = 0; this.slope(); this.rest();
  }
  rest() { const q = this.stn = this.road.stance(this.x, this.z, this.yaw, this.s, FA, RA, TRACK, this.stn); this.y = q.y; this.pitch = -Math.atan(q.gp); this.roll = Math.atan(q.gr); }
  slope() { // ground pitch and roll in the car's own axes
    const p = this.road.at(this.s, this.o), f = [Math.sin(this.yaw), Math.cos(this.yaw)], along = f[0] * p.tx + f[1] * p.tz, right = -f[0] * p.tz + f[1] * p.tx; // forward·tangent, forward·road-right
    const gT = p.g, gR = -p.b - .012 * Math.sign(this.d) * smooth(0, .5, Math.abs(this.d)); this.gradF = along * gT + right * gR; this.gradL = (right * gT - along * gR); // slope towards car-left
    // car-left = (cos yaw, -sin yaw); left·tangent = right, left·roadRight = -along
    this.gp = Math.atan(this.gradF); this.gr = Math.atan(this.gradL); this.along = along;
  }
  step(dt, inp, cfg) {
    const n = Math.max(1, Math.ceil(dt / (1 / 300))), h = dt / n; this.hit = 0; this.scrape = 0; this.nudge = cfg.drift && cfg.ez ? this.edge() : 0; for (let i = 0; i < n; i++) this.sub(h, inp, cfg);
    this.gear = this.rev ? -1 : this.gear; const D = this.dyn, tp = clamp(-this.ax * .0052, -.05, .055), tr = clamp(this.ay * .0085, -.085, .085); // squat, dive and body roll on soft springs
    const m = Math.max(1, Math.ceil(dt / .008)), k = dt / m; for (let i = 0; i < m; i++) { D.dp += ((tp - D.p) * 95 - D.dp * 11) * k; D.p += D.dp * k; D.dr += ((tr - D.r) * 80 - D.dr * 9.5) * k; D.r += D.dr * k; D.dh += (-D.h * 190 - D.dh * 13) * k; D.h += D.dh * k; }
    const sp = Math.abs(this.vx); if (sp > 2 && Math.random() < dt * 14) { D.dh += (Math.random() - .5) * .011 * Math.min(sp, 30); D.dr += (Math.random() - .5) * .010 * Math.min(sp / 10, 2); }
    this.rest(); this.beta = Math.atan2(this.vy, Math.max(2, Math.abs(this.vx)));
  }
  sub(h, inp, cfg) {
    const S = SPEC, m = S.mass, drift = cfg.drift, wet = cfg.wet, mu0 = lerp(.97, .66, wet) * (cfg.tyre || 1) * (drift && cfg.ez ? EZ.mu : 1), sp = Math.hypot(this.vx, this.vy), ez = drift && cfg.ez; this.slope(); if (ez) this.assist(h, inp, sp); else this.u = this.bt = this.dz = this.kick = 0;
    // steering: rack rate and speed-sensitive lock
    const lock = drift ? .92 : .60, ay = mu0 * g * (drift ? 1.6 : 1.12), dMax = inp.raw ? lock : Math.min(lock, S.wb * ay / Math.max(sp * sp, 1) + (drift ? .34 : .055)); let want = clamp(inp.steer, -1, 1) * dMax; if (ez) want = this.u * Math.min(.62, S.wb * mu0 * g * 1.2 / Math.max(sp * sp, 1) + EZ.extra);
    if (ez) want += clamp(this.tail() * smooth(3, 7, sp), -.7, .7); else if (drift && sp > 5) want += clamp(Math.atan2(this.vy, Math.abs(this.vx)) * .78, -.7, .7) * (inp.raw ? 0 : 1); want = clamp(want, -lock, lock); this.steer += clamp(want - this.steer, -h * (inp.raw ? 5 : drift ? 6.5 : 2.9), h * (inp.raw ? 5 : drift ? 6.5 : 2.9));
    this.thr = damp(this.thr, inp.thr, 14, h); this.brk = damp(this.brk, inp.brk, 18, h);
    let thr = this.thr, brk = this.brk, revT = false; if (this.vx < .6 && brk > .05 && thr < .05 && !inp.hold) { if (this.vx > -.1 && !this.rev) this.rev = true; } if (thr > .05 && this.rev && this.vx > -.8) this.rev = false; if (this.rev) { if (this.vx < .3) { revT = true; thr = brk; brk = this.thr; } }
    // powertrain
    const wv = this.spin > 0 ? this.vx * (1 + this.spin) : this.vx, wR = Math.abs(wv) / WR, ratio = (this.rev ? REV : GEARS[this.gear - 1 < 0 ? 0 : this.gear - 1]) * FINAL; let locked = wR * ratio * 9.549; const stall = 850 + 1750 * thr, rpmT = Math.max(locked, lerp(stall, locked, smooth(1500, 3000, locked))); this.rpm = damp(this.rpm, Math.min(rpmT, 6900), 16, h);
    if (this.gear < 1) this.gear = 1; this.shiftT -= h; if (!this.rev && this.shiftT <= 0 && this.vx > 0) { const sport = cfg.sport ? 1 : 0, upAt = lerp(2500 + sport * 900, 6350, Math.pow(thr, 1.4)), dn = lerp(1250, 3300, Math.pow(thr, 1.6)); const est = wR * FINAL * 9.549; if (est * GEARS[this.gear - 1] > upAt && this.gear < 4 && this.spin < .2) { const nx = est * GEARS[this.gear]; if (nx > dn * 1.04 || thr < .4 || est * GEARS[this.gear - 1] > 6450) { this.gear++; this.shiftT = .55; } } else if (this.gear > 1 && est * GEARS[this.gear - 1] < dn && est * GEARS[this.gear - 2] < 6100) { this.gear--; this.shiftT = .5; } }
    const tc = 1 + .85 * clamp(1 - locked / Math.max(this.rpm, 1)), cut = this.shiftT > .32 ? .25 : 1, boost = ez ? EZ.power : drift ? 3.1 : (cfg.power || 1); let Te = torque(this.rpm) * thr * boost * cut; const eb = (1 - thr) * (8 + this.rpm * .0042) * smooth(900, 1500, locked); let Fd = (Te * tc - eb) * ratio * .87 / WR; if (this.rev) Fd = -Fd; if (!this.rev && thr < .05 && sp < 2.2 && brk < .05 && !inp.hold) Fd += 420 * (1 - sp / 2.2) + Math.max(0, m * g * this.gradF) * .8 * (sp < .8 ? 1 : 0); // idle creep
    // loads
    const lf = S.wb * (1 - S.front), lr = S.wb * S.front, W = m * g * Math.cos(this.gp), dW = m * this.ax * S.cgH / S.wb + W * Math.sin(this.gp) * S.cgH / S.wb; let Nf = clamp(W * S.front - dW, 300, W * .95), Nr = W - Nf; const mf = mu0 * (1 - .000011 * (Nf - 5000)) * (drift ? 1.22 : 1), mr = mu0 * (1 - .000011 * (Nr - 4000)) * (ez ? lerp(EZ.grip, EZ.slide, this.dz) : drift ? .84 : 1.05);
    // brakes with ABS and front bias; handbrake locks the rear
    const Fb = brk * m * g * 1.05 * Math.sign(this.vx || 1) * smooth(0, .5, Math.abs(this.vx)); let Ff = -Fb * .68, Fr = -Fb * .32, lockR = false; const capR0 = mr * Nr; if (ez && Fd > 0) Fd *= 1 - EZ.ease * this.dz * smooth(8, 20, sp); if (drift) Fr += Fd; else Ff += Fd; if (ez) { const top = EZ.drive * capR0; if (Fd > top) { Fr += top - Fd; Ff += Math.min(Fd - top, EZ.front * mf * Nf); } if (inp.hb && sp > .5) Fr = -Math.sign(this.vx) * .30 * capR0; } else if (inp.hb && sp > .5) { lockR = true; Fr = -Math.sign(this.vx) * mr * Nr * .78; }
    let capF = mf * Nf, capR = mr * Nr; const over = drift ? Math.abs(Fr) / capR : Math.abs(Ff) / capF; const tcs = !drift && !cfg.tcOff; if (Math.abs(Ff) > capF * .96) Ff = Math.sign(Ff) * capF * (tcs || Fb ? .96 : .82); if (Math.abs(Fr) > capR * .97) Fr = Math.sign(Fr) * capR * (lockR ? .8 : .90); this.spin = damp(this.spin, thr > .2 && over > 1 && !Fb ? clamp((over - 1) * (drift ? 1.1 : tcs ? .12 : .7), 0, drift ? 1.6 : .8) : 0, 7, h);
    // lateral tyre forces. +vy, +steer, +yaw are all to the car's left
    const v = Math.max(Math.abs(this.vx), 1.2), dirV = this.vx < 0 ? -1 : 1, af = Math.atan2(this.vy + lf * this.r, v) - this.steer * dirV, ar = Math.atan2(this.vy - lr * this.r, v), pac = (a, B, C) => Math.sin(C * Math.atan(B * a));
    let Yf = -mf * Nf * pac(af, 9.2, 1.42) * Math.sqrt(Math.max(.06, 1 - (Ff / capF) ** 2)), Yr = -mr * Nr * pac(ar, drift ? 9.5 : 11.5, 1.40) * Math.sqrt(Math.max(drift ? .30 : .10, 1 - (Fr / capR) ** 2)) * (lockR ? .42 : 1);
    this.sen = { Yr: Yr * (lockR ? 1 : 1), capF: mf * Nf, capR: mr * Nr, Fmax: Math.max(300, torque(this.rpm) * boost * cut * tc * ratio * .87 / WR), Fd, fx: this.ax * m }; this.slipF = Math.abs(af) * smooth(2, 6, sp); this.slipR = Math.abs(ar) * smooth(2, 6, sp);
    const drag = .5 * 1.17 * S.CdA * this.vx * Math.abs(this.vx) + S.crr * W * Math.sign(this.vx) * smooth(0, .4, Math.abs(this.vx)); let Fx = Ff * Math.cos(this.steer) + Fr - Yf * Math.sin(this.steer) - drag - W * Math.sin(this.gp), Fy = Yf * Math.cos(this.steer) + Yr + Ff * Math.sin(this.steer) - m * g * Math.sin(this.gr), Mz = lf * (Yf * Math.cos(this.steer) + Ff * Math.sin(this.steer)) - lr * Yr; Mz -= this.r * (drift ? 1700 : 500); if (ez) { if (this.vx > 2) { const b = this.tail(), w = Math.max(this.dz, smooth(.07, .20, Math.abs(b))) * smooth(3, 7, sp), rd = this.ay / Math.max(sp, 4) + EZ.kb * (b - this.bt); Mz += S.Iz * w * clamp(EZ.kr * (rd - this.r), -EZ.max, EZ.max); } } else if (drift && sp > 4 && this.vx > 0) { const b = Math.atan2(this.vy, Math.max(this.vx, .5)), ex = Math.abs(b) - .50; if (ex > 0) { Mz += Math.sign(b) * Math.min(ex * 5200, 5200) * Math.min(1, sp / 8); if (Math.sign(this.r) === -Math.sign(b)) Mz -= this.r * 2600 * Math.min(1, ex * 4); } } // assist: catches the slide before it becomes a spin
    // standing still: hold the car with friction
    if (sp < .35 && ((brk > .1 && !revT) || inp.hold)) { this.vx = this.vy = this.r = 0; this.ax = damp(this.ax, 0, 10, h); this.wf = this.wr = 0; return; }
    const ax = Fx / m, ayy = Fy / m; this.ax = damp(this.ax, ax, 25, h); this.ay = damp(this.ay, ayy, 25, h);
    this.vx += (ax + this.r * this.vy) * h; this.vy += (ayy - this.r * this.vx) * h; this.r += Mz / S.Iz * h;
    const lo = smooth(3.2, 1.0, sp); if (lo > 0) { const kr = this.vx * Math.tan(this.steer) / S.wb; this.r = lerp(this.r, kr, lo * Math.min(1, h * 40)); this.vy = lerp(this.vy, kr * lr, lo * Math.min(1, h * 40)); }
    const sn = Math.sin(this.yaw), cs = Math.cos(this.yaw); this.x += (this.vx * sn + this.vy * cs) * h; this.z += (this.vx * cs - this.vy * sn) * h; this.yaw += this.r * h;
    this.wf = (drift ? this.vx : wv) / WR; this.wr = lockR ? 0 : (drift ? wv : this.vx) / WR; this.lockR = lockR;
    const q = this.road.project(this.x, this.z, this.s); this.s = q.s; this.d = q.d; this.walls(h);
  }
  edge() { // where the car will be in a moment if nothing changes; past the edge of the road, a nudge back towards it
    if (this.vx < 4) return 0; const sn = Math.sin(this.yaw), cs = Math.cos(this.yaw), T = EZ.look, q = this.road.project(this.x + (this.vx * sn + this.vy * cs) * T, this.z + (this.vx * cs - this.vy * sn) * T, this.s + this.vx * T * Math.sign(this.along || 1)), d = q.d, p = this.road.at(q.s, this.o), out = d > 0 ? Math.max(0, d - p.wr + EZ.edge) : Math.min(0, d + p.wl - EZ.edge);
    return clamp(out / 1.6, -1, 1) * EZ.guard * Math.sign(this.along || 1);
  }
  tail() { return Math.atan2(this.vy - SPEC.wb * SPEC.front * this.r, Math.max(Math.abs(this.vx), 2)); } // how far the rear wheels travel sideways; zero in an ordinary turn, however tight
  assist(h, inp, sp) { // what the player is asking for: smoothed steering, whether that means a slide, and the slide angle to hold
    const t = clamp(inp.steer + this.nudge, -1, 1), rate = Math.abs(t) < Math.abs(this.u) || t * this.u < 0 ? EZ.off : EZ.on; this.u += clamp(t - this.u, -rate * h, rate * h);
    const a = Math.abs(this.u), sg = Math.sign(this.u); if (inp.hb && a > .06 && sp > 6) this.kick = sg; else if (this.kick && (sg !== this.kick || a < .06 || sp < 6)) this.kick = 0; // a tap of the handbrake starts a drift that lasts while the steering is held
    const ask = Math.max(smooth(EZ.lo, EZ.hi, a), this.kick ? 1 : 0, smooth(EZ.g0, EZ.g1, this.ay * Math.sign(this.u)) * smooth(.04, .16, a) * EZ.gk) * smooth(6, 10, sp); this.dz = damp(this.dz, ask, ask > this.dz ? 6 : 4, h); this.bt = damp(this.bt, -sg * ask * (EZ.angle + (inp.hb ? EZ.hb : 0)), EZ.bd, h);
  }
  walls() { // four corners of the body against the kerb/parapet line
    const p = this.road.at(this.s, this.o), sn = Math.sin(this.yaw), cs = Math.cos(this.yaw), rx = -p.tz, rz = p.tx; // road-right
    for (const [f, l] of [[2.0, .76], [2.0, -.76], [-2.0, .76], [-2.0, -.76]]) {
      const ox = sn * f + cs * l, oz = cs * f - sn * l, d = this.d + ox * rx + oz * rz, pen = d > p.wr ? d - p.wr : d < -p.wl ? d + p.wl : 0; if (!pen) continue;
      const nx = -Math.sign(pen) * rx, nz = -Math.sign(pen) * rz; this.x += nx * Math.abs(pen); this.z += nz * Math.abs(pen); this.d -= pen;
      this.impulse(nx, nz, ox, oz, .22, .32);
    }
    const e = this.s < 2.5 ? 1 : this.s > this.road.len - 3 ? -1 : 0; if (e) { this.x += p.tx * e * .05; this.z += p.tz * e * .05; const vn = (this.vx * sn + this.vy * cs) * p.tx * e + (this.vx * cs - this.vy * sn) * p.tz * e; if (vn < 0) this.impulse(p.tx * e, p.tz * e, 0, 0, .1, .1); }
  }
  impulse(nx, nz, ox, oz, rest, fr) {
    const sn = Math.sin(this.yaw), cs = Math.cos(this.yaw), m = SPEC.mass, I = SPEC.Iz; let wx = this.vx * sn + this.vy * cs, wz = this.vx * cs - this.vy * sn; const px = wx + this.r * oz, pz = wz - this.r * ox, vn = px * nx + pz * nz; if (vn >= 0) return;
    const rn = oz * nx - ox * nz, J = -(1 + rest) * vn / (1 / m + rn * rn / I), tx = -nz, tz = nx, vt = px * tx + pz * tz, rt = oz * tx - ox * tz, Jt = clamp(-vt / (1 / m + rt * rt / I), -fr * J, fr * J); wx += (nx * J + tx * Jt) / m; wz += (nz * J + tz * Jt) / m; this.r += clamp((rn * J + rt * Jt) / I, -2.2, 2.2); this.vx = wx * sn + wz * cs; this.vy = wx * cs - wz * sn; const k = -vn; if (k > .8) { this.hit = Math.max(this.hit, k); this.dyn.dr += clamp(-vn * .12, -.6, .6) * Math.sign(rn || 1); } this.scrape = Math.max(this.scrape, Math.min(1, Math.abs(vt) / 12));
  }
}
