// Maps: a small one that turns with the car, and the whole route, north up, on shaded relief from the game's own terrain.
import { ZONES } from './world.js';
import { t as tl } from './i18n.js';
import { clamp } from './util.js';

const CELL = 20, F = 'Figtree, system-ui, sans-serif', C = { false: { lo: [205, 217, 205], hi: [243, 243, 236], case: '#8d959d', road: '#ffffff', ink: '#171a20', halo: 'rgba(245,247,248,.92)', mute: '#5c5e62' }, true: { lo: [30, 40, 37], hi: [66, 74, 74], case: '#0c0f12', road: '#aeb7bf', ink: '#eef1f4', halo: 'rgba(17,20,23,.9)', mute: '#9aa3ac' } };
const BLUE = '#3e6ae1';

export class RouteMap {
  constructor(road, ter) {
    this.road = road; this.ter = ter; this.img = {}; this.p = {}; const n = road.n; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; const P = this.path = new Path2D();
    for (let i = 0; i < n; i++) { const x = road.X[i], z = road.Z[i]; x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); i ? P.lineTo(x, z) : P.moveTo(x, z); }
    this.box = [x0, z0, x1, z1]; this.X0 = x0 - 3200; this.Z0 = z0 - 2000; this.w = Math.ceil((x1 - x0 + 6400) / CELL); this.h = Math.ceil((z1 - z0 + 4000) / CELL);
  }
  relief(dark) {
    if (this.img[dark]) return this.img[dark]; const { w, h } = this;
    if (!this.hs) { const H = this.hs = new Float32Array(w * h); for (let j = 0, i = 0; j < h; j++) for (let k = 0; k < w; k++) H[i++] = this.ter.dem(this.X0 + k * CELL, this.Z0 + j * CELL); }
    const H = this.hs, c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'), d = g.createImageData(w, h), { lo, hi } = C[dark];
    for (let j = 0, i = 0; j < h; j++) for (let k = 0; k < w; k++, i++) { // light from the north-west, the usual map convention
      const gx = (H[j * w + Math.min(k + 1, w - 1)] - H[j * w + Math.max(k - 1, 0)]) / (2 * CELL), gz = (H[Math.min(j + 1, h - 1) * w + k] - H[Math.max(j - 1, 0) * w + k]) / (2 * CELL), l = (gx * .55 + gz * .55 + .63) / Math.sqrt(1 + gx * gx + gz * gz), s = clamp(.55 + l * .6, .5, 1.05), e = clamp(H[i] / 1200);
      for (let q = 0; q < 3; q++) d.data[i * 4 + q] = (lo[q] + (hi[q] - lo[q]) * e) * s; d.data[i * 4 + 3] = 255;
    }
    g.putImageData(d, 0, 0); return this.img[dark] = c;
  }
  fit(cv) { const r = Math.min(3, devicePixelRatio || 1), w = cv.clientWidth, h = cv.clientHeight; if (!w) return null; if (cv.width !== Math.round(w * r) || cv.height !== Math.round(h * r)) { cv.width = Math.round(w * r); cv.height = Math.round(h * r); } return [cv.getContext('2d'), w, h, r]; }
  base(g, dark, k, a, b, stage) { // in world metres; k = pixels per metre
    const c = C[dark]; g.imageSmoothingEnabled = true; g.drawImage(this.relief(dark), this.X0 - CELL / 2, this.Z0 - CELL / 2, this.w * CELL, this.h * CELL); g.lineJoin = g.lineCap = 'round'; const w = Math.max(8, 4.2 / k);
    g.strokeStyle = c.case; g.lineWidth = w + 3 / k; g.stroke(this.path); g.strokeStyle = c.road; g.lineWidth = w; g.stroke(this.path);
    if (b > a && stage) { const R = this.road; g.beginPath(); for (let i = Math.ceil(a / R.step); i <= Math.min(R.n - 1, b / R.step); i++) g.lineTo(R.X[i], R.Z[i]); g.strokeStyle = BLUE; g.stroke(); }
  }
  // o: { v, dark, route:[a,b]|null, gates, cars, ghost }
  mini(cv, o) {
    const f = this.fit(cv); if (!f) return; const [g, w, h, r] = f, v = o.v, fx = Math.sin(v.yaw), fz = Math.cos(v.yaw), S = Math.min(w, h); this.z = (this.z ?? 330) + ((300 + Math.min(Math.abs(v.vx), 30) * 7) - (this.z ?? 330)) * .04;
    const k = S / this.z, ox = w / 2, oy = h * .68, on = (x, z) => { const X = x - v.x, Z = z - v.z; return [ox + k * (-fz * X + fx * Z), oy - k * (fx * X + fz * Z)]; };
    g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = o.dark ? '#1e2825' : '#cdd9cd'; g.fillRect(0, 0, cv.width, cv.height); const e = on(0, 0); g.setTransform(-r * k * fz, -r * k * fx, r * k * fx, -r * k * fz, r * e[0], r * e[1]);
    const dn = o.route && o.route[1] < o.route[0], A = !o.route ? 0 : dn ? Math.max(o.route[1], v.s - 1200) : Math.max(o.route[0], v.s), B = !o.route ? 0 : dn ? Math.min(o.route[0], v.s) : Math.min(o.route[1], v.s + 1200); // the stretch still to drive
    this.base(g, o.dark, k, A, B, !!o.route); g.setTransform(r, 0, 0, r, 0, 0);
    const R = this.road, q = this.p; if (o.route) for (const s of o.gates || []) if ((dn ? v.s - s : s - v.s) > 0 && Math.abs(s - v.s) < 900) { R.at(s, q); const [x, y] = on(q.x, q.z); this.flag(g, x, y, s === o.route[1]); }
    for (const c of o.cars || []) { if (c.s < 0) continue; R.at(c.s, q); const d = -c.dir * 1.62, [x, y] = c.col ? on(c.x, c.z) : on(q.x - q.tz * d, q.z + q.tx * d); if (x < -4 || y < -4 || x > w + 4 || y > h + 4) continue; this.dot(g, x, y, c.col ? 4.6 : 3.2, c.col || (o.dark ? '#f2b84b' : '#c46a00')); }
    if (o.ghost) { const [x, y] = on(o.ghost.x, o.ghost.z); this.dot(g, x, y, 3.6, '#7b8794'); }
    this.arrow(g, ox, oy, 0, 1); this.north(g, w, h, fx, fz, o.dark);
  }
  north(g, w, h, fx, fz, dark) { // north is −z; put the letter on the rim in that direction
    const x = -fx, y = fz, m = Math.max(Math.abs(x), Math.abs(y)), X = w / 2 + x / m * (w / 2 - 11), Y = h / 2 + y / m * (h / 2 - 11); g.font = `700 13px ${F}`; g.textAlign = 'center'; g.textBaseline = 'middle'; this.text(g, tl('N'), X, Y, dark, '#d5121e'); }
  text(g, s, x, y, dark, col) { g.lineWidth = 3.5; g.lineJoin = 'round'; g.strokeStyle = C[dark].halo; g.strokeText(s, x, y); g.fillStyle = col && !dark ? col : col ? '#ff6b70' : C[dark].ink; g.fillText(s, x, y); }
  dot(g, x, y, r, c) { g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = c; g.fill(); g.lineWidth = 1.5; g.strokeStyle = '#fff'; g.stroke(); }
  flag(g, x, y, end) { if (!end) return this.dot(g, x, y, 4, BLUE); const u = 3.5; for (let i = 0; i < 9; i++) { g.fillStyle = i % 2 ? '#fff' : '#111'; g.fillRect(x + (i % 3 - 1.5) * u, y + ((i / 3 | 0) - 1.5) * u, u, u); } g.lineWidth = 1; g.strokeStyle = '#111'; g.strokeRect(x - 1.5 * u, y - 1.5 * u, 3 * u, 3 * u); }
  arrow(g, x, y, a, k) { g.save(); g.translate(x, y); g.rotate(a); g.scale(k, k); g.beginPath(); g.moveTo(0, -9); g.lineTo(6.5, 7); g.lineTo(0, 3.6); g.lineTo(-6.5, 7); g.closePath(); g.lineJoin = 'round'; g.lineWidth = 3; g.strokeStyle = '#fff'; g.stroke(); g.fillStyle = '#d5121e'; g.fill(); g.restore(); }
  full(cv, o) {
    const f = this.fit(cv); if (!f) return; const [g, w, h, r] = f, [x0, z0, x1, z1] = this.box, k = Math.min((h - 34) / (z1 - z0), (w - 150) / (x1 - x0)), cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, on = (x, z) => [w / 2 + k * (x - cx), h / 2 + k * (z - cz)], v = o.v, R = this.road, q = this.p;
    g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = o.dark ? '#1e2825' : '#cdd9cd'; g.fillRect(0, 0, cv.width, cv.height); const e = on(0, 0); g.setTransform(r * k, 0, 0, r * k, r * e[0], r * e[1]); this.base(g, o.dark, k, Math.min(...o.route || [0]), Math.max(...o.route || [0]), !!o.route); g.setTransform(r, 0, 0, r, 0, 0);
    g.font = `600 13px ${F}`; g.textBaseline = 'middle'; const used = [[8, h - 36, 16 + Math.max(36, 1000 * k), h]]; // the scale bar's corner
    for (const z of ZONES) { R.at(z.s, q); const [x, y] = on(q.x, q.z), tw = g.measureText(z.n).width; this.dot(g, x, y, 3.6, BLUE); let best = null; // the side that covers least road and no other name
      for (const sd of [1, -1]) for (const dy of [0, -9, 9]) { const a = sd > 0 ? x + 9 : x - 9 - tw, b = y + dy; if (a < 4 || a + tw > w - 4 || b < 9 || b > h - 9) continue; let c = Math.abs(dy) * .3; for (const u of used) if (a < u[2] + 4 && a + tw > u[0] - 4 && b - 8 < u[3] && b + 8 > u[1]) c += 500; for (let i = 0; i < R.n; i += 12) { const [X, Y] = on(R.X[i], R.Z[i]); if (X > a - 2 && X < a + tw + 2 && Math.abs(Y - b) < 8) c += 4; } if (!best || c < best[0]) best = [c, a, b]; }
      if (best) { g.textAlign = 'left'; this.text(g, z.n, best[1], best[2], o.dark); used.push([best[1], best[2] - 8, best[1] + tw, best[2] + 8]); } }
    for (const c of o.cars || []) if (c.col && c.s > 0) { const [a, b] = on(c.x, c.z); this.dot(g, a, b, 5, c.col); g.textAlign = a > w - 120 ? 'right' : 'left'; this.text(g, c.nick, a + (a > w - 120 ? -10 : 10), b, o.dark); } // friends
    const [x, y] = on(v.x, v.z); this.arrow(g, x, y, Math.PI - v.yaw, 1.15); const m = 1000 * k; g.font = `600 13px ${F}`; g.textAlign = 'left'; g.lineWidth = 5; g.strokeStyle = C[o.dark].halo; g.lineCap = 'butt'; g.beginPath(); g.moveTo(12, h - 12); g.lineTo(12 + m, h - 12); g.stroke(); g.lineWidth = 2.5; g.strokeStyle = C[o.dark].ink; g.stroke(); this.text(g, '1 km', 12, h - 24, o.dark); g.textAlign = 'center'; this.text(g, tl('N'), w - 16, 26, o.dark, '#d5121e'); this.arrowN(g, w - 16, 12); }
  arrowN(g, x, y) { g.beginPath(); g.moveTo(x, y - 6); g.lineTo(x + 5, y + 4); g.lineTo(x - 5, y + 4); g.closePath(); g.fillStyle = '#d5121e'; g.fill(); }
}
