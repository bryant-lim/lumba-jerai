// Small shared helpers: maths, seeded noise, data decoding, canvas textures.
import * as THREE from 'three';
export const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v;
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
export const damp = (a, b, rate, dt) => lerp(a, b, 1 - Math.exp(-rate * dt));
export const wrapPi = a => { a = (a + Math.PI) % (2 * Math.PI); return a < 0 ? a + Math.PI : a - Math.PI; };
export function rng(seed) { let s = seed >>> 0 || 1; return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
export const hash2 = (x, y) => { let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) | 0; h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
export function noise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  return lerp(lerp(hash2(xi, yi), hash2(xi + 1, yi), u), lerp(hash2(xi, yi + 1), hash2(xi + 1, yi + 1), u), v);
}
export function fbm(x, y, o = 4) { let a = .5, s = 0; for (let i = 0; i < o; i++) { s += a * noise(x, y); x = x * 2.03 + 17.1; y = y * 2.03 - 9.7; a *= .5; } return s; }
export function i16(b64, scale) {
  const s = atob(b64), n = s.length / 2, out = new Float32Array(n);
  for (let i = 0; i < n; i++) { let v = s.charCodeAt(2 * i) | s.charCodeAt(2 * i + 1) << 8; if (v > 32767) v -= 65536; out[i] = v / scale; }
  return out;
}
export function canvas(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); return c; }
export function tex(w, h, draw, o = {}) {
  const t = new THREE.CanvasTexture(canvas(w, h, draw));
  t.colorSpace = o.linear ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  if (o.repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = o.aniso || 8; return t;
}
// Tileable RGBA noise: R = fbm, G = other fbm, B = fine grain, A = 1
export function noiseTexture(size = 256) {
  const d = new Uint8Array(size * size * 4), r = rng(77);
  const layers = [4, 8, 16, 32, 64].map(n => ({ n, a: Float32Array.from({ length: n * n }, r), b: Float32Array.from({ length: n * n }, r) }));
  const at = (g, n, x, y) => { const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), X = xi % n, Y = yi % n, X1 = (X + 1) % n, Y1 = (Y + 1) % n; return lerp(lerp(g[Y * n + X], g[Y * n + X1], u), lerp(g[Y1 * n + X], g[Y1 * n + X1], u), v); };
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let p = 0, q = 0, w = .5, sum = 0;
    for (const l of layers) { p += w * at(l.a, l.n, x / size * l.n, y / size * l.n); q += w * at(l.b, l.n, x / size * l.n, y / size * l.n); sum += w; w *= .55; }
    const i = (y * size + x) * 4; d[i] = clamp((p / sum - .5) * 1.7 + .5) * 255; d[i + 1] = clamp((q / sum - .5) * 1.7 + .5) * 255; d[i + 2] = r() * 255; d[i + 3] = 255;
  }
  const t = new THREE.DataTexture(d, size, size); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}
export const fmtTime = t => { if (t == null || !isFinite(t)) return '–:––.–––'; const m = Math.floor(t / 60), s = t - m * 60; return m + ':' + (s < 10 ? '0' : '') + s.toFixed(3); };
export const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
