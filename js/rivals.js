// The other players' cars. Each browser drives only its own car and sends where it is about 20 times a second;
// between those messages the others are carried forward along their curve, so everyone is drawn where they are now, not where they were.
// Quacks like Traffic (on, cars, collide, dip), so the map, the lane view and Self Drive see players the way they see traffic.
import * as THREE from 'three';
import { Bezza, FA, RA, TRACK, WR } from './car.js';
import { clamp, wrapPi, smooth } from './util.js';
export const F = { brake: 1, low: 2, left: 4, right: 8, rev: 16, soft: 32, slide: 64 }; // soft: just put back on the road or finished, so nobody can hit it
export class Rivals {
  constructor(road, scene, shell, atm, traffic, box) { Object.assign(this, { road, scene, shell, atm, traffic, box }); this.cars = []; this.on = true; this.spare = []; this.dip = false; this.w = new THREE.Vector3(); }
  // keep one car per player on the road; players: [{ id, nick, color, metal, finish }]
  sync(players) {
    for (const c of [...this.cars]) if (!players.some(p => p.id === c.id)) { c.b.group.visible = false; c.tag.remove(); this.spare.push(c.b); this.cars.splice(this.cars.indexOf(c), 1); }
    for (const p of players) {
      let c = this.cars.find(q => q.id === p.id); if (!c) { const b = this.spare.pop() || this.make(), tag = document.createElement('div'); tag.className = 'tag'; tag.hidden = true; this.box.append(tag); c = { id: p.id, b, tag, kind: 'sedan', s: -1, d: 0, v: 0, dir: 1, at: 0, ex: 0, ez: 0, ea: 0, f: 0, kx: 0, kz: 0 }; b.group.visible = false; this.cars.push(c); }
      if (c.nick !== p.nick) { c.nick = p.nick; c.tag.textContent = p.nick; c.b.setPlate(p.nick.toUpperCase().slice(0, 10)); } const k = p.color + p.metal + p.finish; if (c.k !== k) { c.k = k; c.col = p.color; c.b.setPaint(p.color, p.metal, p.finish); }
    }
  }
  make() { const b = new Bezza({ shell: this.shell }); b.group.rotation.order = 'YXZ'; this.scene.add(b.group); this.atm.useEnv(b.paint); return b; }
  clear() { this.sync([]); for (const l of this.traffic.lamps) l.intensity = 0; this.dip = false; }
  park() { for (const c of this.cars) { c.s = -1; c.at = 0; c.p = null; c.b.group.visible = false; c.tag.hidden = true; } } // forget old positions before a new start
  got(id, p, now) { const c = this.cars.find(q => q.id === id); if (!c || c.p && p[0] <= c.p[0]) return; const o = c.p && c.x != null ? [c.x, c.z, c.yaw] : null; c.p = p; c.at = now; if (o) { const q = this.ahead(p, now); c.ex = o[0] - q[0]; c.ez = o[1] - q[1]; c.ea = wrapPi(o[2] - q[2]); if (Math.hypot(c.ex, c.ez) > 9) c.ex = c.ez = c.ea = 0; } }
  ahead(p, now) { const t = clamp((now - p[0]) / 1000, 0, .45); return [p[1] + p[4] * t + .5 * p[6] * p[5] * t * t, p[2] + p[5] * t - .5 * p[6] * p[4] * t * t, p[3] + p[6] * t]; }
  update(dt, v, now, night, t, wet, smoke) {
    for (const c of this.cars) {
      const g = c.b.group, p = c.p; if (!p) continue; const q = this.ahead(p, now), k = Math.exp(-9 * dt), quiet = now - c.at; c.ex *= k; c.ez *= k; c.ea *= k; c.x = q[0] + c.ex; c.z = q[1] + c.ez; c.yaw = q[2] + c.ea; c.f = p[9]; c.away = quiet > 1200;
      const j = this.road.project(c.x, c.z, c.s > 0 && Math.abs(c.s - p[8]) < 40 ? c.s : p[8]); c.s = clamp(j.s, 1, this.road.len - 1); c.d = j.d; const r = this.road.at(c.s, this.o ||= {}), sn = Math.sin(c.yaw), cs = Math.cos(c.yaw); c.dir = sn * r.tx + cs * r.tz >= 0 ? 1 : -1; const fwd = c.away ? 0 : p[4] * sn + p[5] * cs; c.v = Math.abs(fwd); const h = Math.exp(-5 * dt); c.kx *= h; c.kz *= h; c.vx = c.away ? 0 : p[4] + c.kx; c.vz = c.away ? 0 : p[5] + c.kz; // k: the push we just gave them, until their own report of it arrives
      const st = c.q = this.road.stance(c.x, c.z, c.yaw, c.s, FA, RA, TRACK, c.q); g.visible = Math.abs(c.s - v.s) < 900; g.position.set(c.x, st.y, c.z); g.rotation.set(-Math.atan(st.gp), c.yaw, Math.atan(st.gr)); const w = fwd / WR;
      c.b.update(dt, { steer: p[7], wf: w, wr: w, pitch: 0, roll: clamp(p[6] * fwd * .004, -.05, .05), heave: 0, trv: st.w, rain: this.rain || 0 }); c.b.setLights({ low: c.low = !!(c.f & F.low), brake: !!(c.f & F.brake), rev: !!(c.f & F.rev), left: !!(c.f & F.left), right: !!(c.f & F.right), t });
      if (c.f & F.slide && !c.away && g.visible && Math.random() < dt * 34) for (const e of [TRACK, -TRACK]) smoke.add(c.x + sn * RA + cs * e, st.y + .12, c.z + cs * RA - sn * e, c.vx * .25, .6, c.vz * .25, .5, .10 * (1 - wet * .8));
    }
    this.dip = this.traffic.beams(this.cars.filter(c => c.p), v);
  }
  // Our half of a touch: the other player's browser works out theirs from our position.
  collide(v, soft) {
    if (soft || !this.solid) return 0; let hit = 0; const sn = Math.sin(v.yaw), cs = Math.cos(v.yaw);
    for (const c of this.cars) {
      if (!c.p || c.away || c.f & F.soft || Math.hypot(c.x - v.x, c.z - v.z) > 5) continue; const s2 = Math.sin(c.yaw), c2 = Math.cos(c.yaw); let best = null;
      for (const a of [-1.25, 0, 1.25]) for (const b of [-1.25, 0, 1.25]) { const dx = v.x + sn * a - c.x - s2 * b, dz = v.z + cs * a - c.z - c2 * b, d = Math.hypot(dx, dz); if (d < 1.56 && d > 1e-3 && (!best || d < best.d)) best = { d, a, nx: dx / d, nz: dz / d }; }
      if (!best) continue; const { a, nx, nz } = best, pen = Math.min(1.56 - best.d, .25); v.x += nx * pen * .6; v.z += nz * pen * .6; const X = v.vx * sn + v.vy * cs, Z = v.vx * cs - v.vy * sn, vn = (X - c.vx) * nx + (Z - c.vz) * nz; if (vn >= 0) continue;
      hit = Math.max(hit, -vn); const J = Math.min(-.6 * vn, 9); c.kx -= nx * J; c.kz -= nz * J; c.vx -= nx * J; c.vz -= nz * J; const U = X + nx * J, W = Z + nz * J; v.vx = U * sn + W * cs; v.vy = U * cs - W * sn; v.r += clamp((cs * a * nx - sn * a * nz) * J * .35, -1, 1);
    } return hit;
  }
  tags(cam, w, h, show) { // names float above the cars
    for (const c of this.cars) { const e = c.tag; let ok = show && c.p && c.b.group.visible; if (ok) { const p = this.w.set(c.x, c.b.group.position.y + 1.95, c.z), d = p.distanceTo(cam.position); p.project(cam); ok = p.z < 1 && Math.abs(p.x) < 1.1 && Math.abs(p.y) < 1.1 && d < 260; if (ok) { e.style.transform = `translate(${((p.x + 1) / 2 * w).toFixed(1)}px,${((1 - p.y) / 2 * h).toFixed(1)}px) translate(-50%,-100%)`; e.style.opacity = (smooth(260, 160, d) * (c.away ? .45 : 1)).toFixed(2); } } if (e.hidden === ok) e.hidden = !ok; }
  }
}
