// Left and right steering buttons. A button is only on or off, so how far the wheels turn has to come from somewhere:
// full lock at 60 km/h throws the car across the lane, and too little will not take a hairpin. So a press turns the wheels
// about as much as the road ahead bends, plus a bit to move across the lane, plus more when this press brings the car back in
// line with the road, and less once it already points past the bend. Held on a straight, it grows, to get
// out of someone's way. It never steers without a press.
import { clamp, lerp, smooth, wrapPi } from './util.js';
import { SPEC } from './physics.js';
export const TH = { side: 1.7, hard: 9, more: 1.08, see: .6, near: 5, back: 2, cut: 4.4, least: .95, look: .1, t: .76, on: 15, off: 17, slow: 5, h0: .2, h1: 1 }; // picked by running simulated thumbs over the road
export class Thumbs {
  constructor(road) { this.road = road; this.u = 0; this.held = 0; this.last = 0; this.o = {}; }
  // dir: 1 left, -1 right, 0 none. Returns steering from -1 to 1, as the keyboard would give it.
  step(dt, dir, v, drift, wet = 0) {
    this.held = dir && dir === this.last ? this.held + dt : 0; this.last = dir; let want = dir; const sp = Math.max(Math.abs(v.vx), .1);
    if (dir && !drift && sp > TH.slow * .6) { // drift mode has its own steering help
      const go = v.along >= 0 ? 1 : -1, at = m => this.road.at(clamp(v.s + go * m, 0, this.road.len), this.o), p = at(sp * TH.look);
      const turn = wrapPi(Math.atan2(p.tx * go, p.tz * go) - v.yaw - Math.atan2(v.vy, sp)) * dir; // angle this press still has to turn the car to follow the road; below 0 it has turned past it
      let k = 0; for (let z = 0, end = TH.near + sp * TH.see; z <= end; z += 3) k = Math.max(k, at(z).k * go * -dir); // tightest bend just ahead, on the side being pressed
      const hold = smooth(TH.h0, TH.h1, this.held) * (1 - smooth(.004, .014, k)), side = lerp(TH.side, TH.hard, hold) / Math.max(sp * sp, 9), curve = Math.max(side * TH.least, side + k * TH.more + turn * (turn > 0 ? TH.back : TH.cut) / (sp * TH.t + 2));
      const full = Math.min(.60, SPEC.wb * lerp(.97, .66, wet) * 9.81 * 1.12 / Math.max(sp * sp, 1) + .055); // the most the car turns its wheels at this speed (Vehicle.sub)
      want = dir * lerp(1, clamp(Math.atan(SPEC.wb * curve) * (1 + .0022 * sp * sp) / full, .06, 1), smooth(TH.slow * .6, TH.slow * 1.4, sp));
    }
    const r = (want === 0 || want * this.u < 0 ? TH.off : TH.on) * dt; this.u += clamp(want - this.u, -r, r); return this.u;
  }
}
