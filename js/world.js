// The mountain: real SRTM-derived terrain, the real Jalan Gunung Jerai alignment,
// and everything built beside it. World axes: x east, y up, z south, metres.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, lerp, smooth, i16, noise, fbm, hash2, rng, tex } from './util.js';
import { G } from './atmos.js';

export const DOWN_END = 140; // where the downhill race finishes, metres from the bottom of the road
export const ZONES = [   // stage gates and places, metres along the road
  { s: 30, n: 'Guar Chempedak' }, { s: 1150, n: 'Kaki Gunung' }, { s: 3950, n: 'Tangga Kenari' }, { s: 6000, n: 'KM 6' },
  { s: 7850, n: 'Muzium Perhutanan' }, { s: 9600, n: 'Jerai Hill Resort' }, { s: 11000, n: 'Persisiran Sungai Yan' }, { s: 12010, n: 'Puncak Jerai' }
];
const PLAZA = [ // s, half length, extra width left (-), right (+)
  [9640, 62, 0, 13], [7875, 26, 0, 8], [3943, 20, 6, 0], [12045, 46, 9, 9], [6000, 24, 6, 0], [5000, 20, 0, 5]
];

export const LIFT = .02;
export class Road {
  constructor(d) {
    this.step = d.step; this.n = d.n; this.X = i16(d.x, 8); this.Z = i16(d.z, 8); this.Y = i16(d.y, 20); this.len = (d.n - 1) * d.step; this.buildings = d.b;
    const n = this.n, sm = (A, w) => { const B = new Float32Array(n); for (let i = 0; i < n; i++) { let s = 0, c = 0; for (let j = -w; j <= w; j++) { const k = clamp(i + j, 0, n - 1), q = w + 1 - Math.abs(j); s += A[k] * q; c += q; } B[i] = s / c; } return B; };
    this.X = sm(this.X, 1); this.Z = sm(this.Z, 1); this.Y = sm(this.Y, 4);
    this.TX = new Float32Array(n); this.TZ = new Float32Array(n); this.K = new Float32Array(n); this.GR = new Float32Array(n);
    for (let i = 0; i < n; i++) { const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), dx = this.X[b] - this.X[a], dz = this.Z[b] - this.Z[a], l = Math.hypot(dx, dz); this.TX[i] = dx / l; this.TZ[i] = dz / l; this.GR[i] = (this.Y[b] - this.Y[a]) / ((b - a) * this.step); }
    for (let i = 1; i < n - 1; i++) this.K[i] = Math.atan2(this.TX[i - 1] * this.TZ[i + 1] - this.TZ[i - 1] * this.TX[i + 1], this.TX[i - 1] * this.TX[i + 1] + this.TZ[i - 1] * this.TZ[i + 1]) / (2 * this.step); // + = turning right
    this.K = sm(this.K, 2);
    this.B = sm(this.K.map(k => clamp(k * 1.5, -.065, .065)), 6);  // superelevation: right edge drops when turning right
    this.WL = new Float32Array(n); this.WR = new Float32Array(n);  // corridor half-widths (collision line)
    for (let i = 0; i < n; i++) { const s = i * this.step, v = 1 - smooth(950, 1150, s); let l = 4.15 + v * 1.7, r = l; for (const p of PLAZA) { const w = smooth(p[1], p[1] * .45, Math.abs(s - p[0])); l += p[2] * w; r += p[3] * w; } this.WL[i] = l; this.WR[i] = r; }
    this.hash = new Map(); for (let i = 0; i < n; i++) { const k = this.key(this.X[i], this.Z[i]); (this.hash.get(k) || this.hash.set(k, []).get(k)).push(i); }
    this.o = {};
  }
  key(x, z) { return Math.floor(x / 40) * 73856 + Math.floor(z / 40); }
  at(s, o = {}) {
    const f = clamp(s / this.step, 0, this.n - 1.001), i = f | 0, t = f - i, j = i + 1, L = A => A[i] + (A[j] - A[i]) * t;
    o.s = s; o.x = L(this.X); o.z = L(this.Z); o.y = L(this.Y); o.tx = L(this.TX); o.tz = L(this.TZ); const m = Math.hypot(o.tx, o.tz); o.tx /= m; o.tz /= m; o.k = L(this.K); o.g = L(this.GR); o.b = L(this.B); o.wl = L(this.WL); o.wr = L(this.WR); return o;
  }
  // nearest point on the centre line; hint = previous s for continuity
  project(x, z, hint) {
    let i0 = 0, i1 = this.n - 2; if (hint != null) { const h = Math.round(hint / this.step); i0 = Math.max(0, h - 9); i1 = Math.min(this.n - 2, h + 9); }
    let best = 1e9, bs = 0, bd = 0;
    for (let i = i0; i <= i1; i++) { const ax = this.X[i], az = this.Z[i], dx = this.X[i + 1] - ax, dz = this.Z[i + 1] - az, l2 = dx * dx + dz * dz, t = clamp(((x - ax) * dx + (z - az) * dz) / l2), px = x - ax - dx * t, pz = z - az - dz * t, d = px * px + pz * pz; if (d < best) { best = d; bs = (i + t) * this.step; bd = dx * pz - dz * px > 0 ? 1 : -1; } }
    return { s: bs, d: bd * Math.sqrt(best) };   // d > 0 = right of travel (uphill direction)
  }
  height(s, d) { const p = this.at(s, this.o); return p.y - d * p.b - .012 * Math.min(Math.abs(d), 4) + LIFT; }   // top of the rendered asphalt
  surf(x, z, hint) { // same rows and triangles as the rendered road
    const q = this.project(x, z, hint), X = this.X, Z = this.Z, TX = this.TX, TZ = this.TZ; let i = clamp(Math.floor(q.s / this.step), 0, this.n - 2); const al = k => (x - X[k]) * TX[k] + (z - Z[k]) * TZ[k];
    for (let g = 0; g < 4; g++) { if (al(i) < 0 && i > 0) i--; else if (al(i + 1) > 0 && i < this.n - 2) i++; else break; }
    const a = al(i), b = al(i + 1), t = clamp(a / (a - b || 1)), lat = k => (x - X[k]) * -TZ[k] + (z - Z[k]) * TX[k], hy = (k, d) => this.Y[k] - d * this.B[k] - .012 * Math.min(Math.abs(d), 4);
    // position across the quad, measured on the line between the two rows
    const d = lerp(lat(i), lat(i + 1), t), E = this.rows; if (E) { const vx = (k, j) => { const e = E[k * 7 + j]; return [X[k] - TZ[k] * e, hy(k, e), Z[k] + TX[k] * e]; }; let j = 0; while (j < 5 && lerp(E[i * 7 + j + 1], E[i * 7 + j + 8], t) < d) j++;
      for (const q2 of [j, j - 1, j + 1]) { if (q2 < 0 || q2 > 5) continue; const A = vx(i, q2), B = vx(i, q2 + 1), C = vx(i + 1, q2), D = vx(i + 1, q2 + 1); for (const [P, Q, R] of [[A, B, C], [B, D, C]]) { const m = (Q[2] - R[2]) * (P[0] - R[0]) + (R[0] - Q[0]) * (P[2] - R[2]), u = ((Q[2] - R[2]) * (x - R[0]) + (R[0] - Q[0]) * (z - R[2])) / m, w = ((R[2] - P[2]) * (x - R[0]) + (P[0] - R[0]) * (z - R[2])) / m; if (u >= -1e-4 && w >= -1e-4 && u + w <= 1.0001) return u * P[1] + w * Q[1] + (1 - u - w) * R[1] + LIFT; } } }
    return lerp(hy(i, d), hy(i + 1, d), t) + LIFT;
  }
  // rest a car on its four contact patches: body plane plus what each wheel must travel
  stance(x, z, yaw, hint, f, r, t, o = { w: [0, 0, 0, 0] }) {
    const sn = Math.sin(yaw), cs = Math.cos(yaw), h = (a, b) => this.surf(x + sn * a + cs * b, z + cs * a - sn * b, hint), H = [h(f, t), h(f, -t), h(r, t), h(r, -t)], F = (H[0] + H[1]) / 2, R = (H[2] + H[3]) / 2, wb = f - r;
    o.y = F - (F - R) * f / wb; o.gp = (F - R) / wb; o.gr = ((H[0] + H[2]) - (H[1] + H[3])) / (4 * t); [[f, t], [f, -t], [r, t], [r, -t]].forEach(([a, b], i) => { o.w[i] = H[i] - (o.y + a * o.gp + b * o.gr); }); return o;
  }
  // two nearest legs, for terrain shaping
  legs(x, z, R = 60) {
    const cx = Math.floor(x / 40), cz = Math.floor(z / 40), r = Math.ceil(R / 40); let a = null, b = null; const c = [];
    for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) { const l = this.hash.get((cx + i) * 73856 + cz + j); if (l) for (const k of l) { const d = Math.hypot(this.X[k] - x, this.Z[k] - z); if (d < R) c.push(k, d); } }
    let bi = -1, bd = 1e9; for (let i = 0; i < c.length; i += 2) if (c[i + 1] < bd) { bd = c[i + 1]; bi = c[i]; }
    if (bi < 0) return null; let ci = -1, cd = 1e9; for (let i = 0; i < c.length; i += 2) if (Math.abs(c[i] - bi) > 14 && c[i + 1] < cd) { cd = c[i + 1]; ci = c[i]; }
    const pj = k => { const q = this.project(x, z, k * this.step), i = clamp(Math.round(q.s / this.step), 0, this.n - 1), w = q.d < 0 ? this.WL[i] : this.WR[i]; return { s: q.s, d: q.d, e: Math.abs(q.d) - w, h: this.height(q.s, clamp(q.d, -w - 1, w + 1)) }; };
    a = pj(bi); if (ci >= 0) { b = pj(ci); if (Math.abs(b.s - a.s) < 20) b = null; } return [a, b];
  }
}

export class Terrain {
  constructor(data, road, scene, q) {
    this.road = road; this.scene = scene; this.q = q; this.N = data.map(t => ({ ...t, h: i16(t.b64, t.scale), b64: 0 })); this.nodes = new Map(); this.queue = []; this.group = new THREE.Group(); scene.add(this.group);
    this.cells = q.cells; this.base = 64; this.levels = 7; this.makeMaterial(); this.makeFar(); this.makeIndex(); this.t = {};
  }
  grid(g, x, z) {
    const fx = clamp((x - g.x0) / g.cell, 1, g.nx - 3), fz = clamp((z - g.z0) / g.cell, 1, g.nz - 3), i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, H = g.h, n = g.nx;
    const c = (a, b, c, d, t) => b + .5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a))), r = k => { const o = (j + k) * n + i; return c(H[o - 1], H[o], H[o + 1], H[o + 2], u); };
    return c(r(-1), r(0), r(1), r(2), v);
  }
  dem(x, z) { const g = this.N[0]; if (x > g.x0 + 60 && x < -g.x0 - 660 && z > g.z0 + 60 && z < -g.z0 - 60) return this.grid(g, x, z); return this.grid(this.N[1], x, z); }
  // final ground height. cell = mesh resolution, so coarse LODs stay under the road
  H(x, z, cell = 0, out) {
    let h = this.dem(x, z); const m = smooth(12, 60, h); if (m > 0) h += ((fbm(x * .021, z * .021, 3) - .45) * 9 + (fbm(x * .11, z * .11, 2) - .4) * 2.2) * m;
    const L = this.road.legs(x, z); let e = 60, side = 0;
    if (L) {
      const [a, b] = L; let hr = a.h; e = a.e; side = Math.sign(a.d); if (b) { const wa = 1 / Math.pow(Math.max(a.e, 0) + .4, 2), wb = 1 / Math.pow(Math.max(b.e, 0) + .4, 2); hr = (a.h * wa + b.h * wb) / (wa + wb); }
      const flat = .7 + cell * .9, df = h - hr, B = df > 0 ? 4 + df * .75 : 7 + -df * 1.7, t = smooth(0, clamp(B, 4, 44), e - flat), under = e < flat + .5 ? .10 + cell * .10 : 0;
      h = lerp(hr - under, h, t); if (e < 1) h = hr - .10 - cell * .10;
    }
    if (out) { out.e = e; out.side = side; out.s = L ? L[0].s : -1; } return h;
  }
  makeMaterial() {
    const N = G.uNoise;
    this.mat = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
    this.mat.onBeforeCompile = s => {
      Object.assign(s.uniforms, { uNoise: N, uWet: G.uWet, uTime: G.uTime });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aE; varying float vE; varying vec3 vW; varying vec3 vNw;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvE=aE; vW=(modelMatrix*vec4(position,1.)).xyz; vNw=normal;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        uniform sampler2D uNoise; uniform float uWet,uTime; varying float vE; varying vec3 vW; varying vec3 vNw; float gRough; vec3 gN;`)
        .replace('#include <map_fragment>', `
        float dc=length(vW-cameraPosition); vec3 n0=normalize(vNw); float st=1.-n0.y;
        vec4 a=texture2D(uNoise,vW.xz*.31), b=texture2D(uNoise,vW.xz*.037), c=texture2D(uNoise,vW.xz*.0043+.2), f=texture2D(uNoise,vW.xz*1.7);
        vec2 wv=abs(n0.x)>abs(n0.z)?vW.zy:vW.xy; vec4 w1=texture2D(uNoise,wv*.21), w2=texture2D(uNoise,wv*vec2(.05,.9));
        vec3 litter=mix(vec3(.105,.068,.036),vec3(.21,.135,.068),a.r*f.b); litter=mix(litter,vec3(.055,.085,.022),smoothstep(.45,.72,b.g)*.8);
        vec3 grass=mix(vec3(.065,.115,.024),vec3(.15,.2,.05),a.g)*mix(.75,1.15,f.b);
        vec3 soil=mix(vec3(.20,.085,.038),vec3(.36,.185,.09),w1.r); soil*=mix(.72,1.1,w2.r); soil=mix(soil,vec3(.07,.10,.03),smoothstep(.52,.75,w1.g)*.75);
        vec3 rock=mix(vec3(.16,.15,.13),vec3(.36,.34,.30),w1.r)*mix(.7,1.08,w2.g);
        vec3 can=mix(vec3(.020,.045,.012),vec3(.075,.125,.030),b.r); can=mix(can,vec3(.10,.14,.045),smoothstep(.55,.85,a.r)*.7); can*=mix(.72,1.2,c.r); can=mix(can,vec3(.035,.075,.035),smoothstep(.5,.8,c.g)*.5);
        float low=1.-smoothstep(14.,34.,vW.y+c.r*8.);
        vec2 fi=vW.xz*mat2(.96,-.28,.28,.96)/vec2(74.,31.); vec2 fg=fract(fi); float fh=texture2D(uNoise,floor(fi)*.137).r; float bund=smoothstep(.0,.035,min(fg.x,1.-fg.x))*smoothstep(.0,.08,min(fg.y,1.-fg.y));
        vec3 paddy=mix(vec3(.13,.21,.045),vec3(.27,.26,.09),smoothstep(.35,.7,fh)); paddy=mix(paddy,vec3(.10,.13,.10),step(.72,fh)); paddy=mix(vec3(.09,.12,.035),paddy*mix(.85,1.1,a.r),bund);
        float near=smoothstep(26.,9.,vE);
        vec3 col=mix(litter,can,smoothstep(120.,330.,dc)); col=mix(col,mix(paddy,grass,near),low*(1.-smoothstep(.02,.08,st)));
        col=mix(col,grass*.9,smoothstep(3.4,.4,vE)*.55*(1.-smoothstep(.12,.3,st)));
        float cut=smoothstep(.12,.30,st)*near; col=mix(col,mix(soil,rock,smoothstep(.55,.72,w1.g+b.r*.25)),cut);
        float cliff=smoothstep(.42,.62,st)*(1.-near); col=mix(col,rock,cliff*.7*smoothstep(.45,.6,b.g));
        gRough=mix(1.,.62,uWet*.8); 
        float sea=step(vW.y,.55)*step(vW.x,-2500.); if(sea>.5){ col=mix(vec3(.03,.085,.10),vec3(.075,.14,.12),c.r); gRough=.24; }
        col*=mix(1.,.62,uWet*(1.-sea)); gN=vec3(a.r-.5,0.,a.g-.5)*mix(1.3,.0,smoothstep(20.,160.,dc))+vec3(b.r-.5,0.,b.g-.5)*smoothstep(150.,500.,dc)*2.2*(1.-low)*(1.-sea);
        diffuseColor.rgb=col;`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=gRough;')
        .replace('#include <normal_fragment_maps>', 'normal=normalize(normal+(viewMatrix*vec4(gN,0.)).xyz*.55);');
    };
  }
  makeFar() {
    const g = this.N[1], n0 = this.N[0], geo = new THREE.BufferGeometry(), P = new Float32Array(g.nx * g.nz * 3), idx = [];
    for (let j = 0; j < g.nz; j++) for (let i = 0; i < g.nx; i++) { const o = (j * g.nx + i) * 3; P[o] = g.x0 + i * g.cell; P[o + 1] = g.h[j * g.nx + i]; P[o + 2] = g.z0 + j * g.cell; }
    this.ext = this.base * 2 ** (this.levels - 1); const E = this.ext * 1.0;  // root tiles: 2x4 of ext
    this.roots = []; for (let i = -2; i < 1; i++) for (let j = -2; j < 2; j++) this.roots.push([i, j]);
    const x0 = -2 * E + g.cell, x1 = E - g.cell, z0 = -2 * E + g.cell, z1 = 2 * E - g.cell;
    for (let j = 0; j < g.nz - 1; j++) for (let i = 0; i < g.nx - 1; i++) { const x = g.x0 + i * g.cell, z = g.z0 + j * g.cell; if (x > x0 && x + g.cell < x1 && z > z0 && z + g.cell < z1) continue; const a = j * g.nx + i, b = a + 1, c = a + g.nx, d = c + 1; idx.push(a, c, b, b, c, d); }
    geo.setAttribute('position', new THREE.BufferAttribute(P, 3)); geo.setAttribute('aE', new THREE.BufferAttribute(new Float32Array(g.nx * g.nz).fill(60), 1)); geo.setIndex(idx); geo.computeVertexNormals(); const m = new THREE.Mesh(geo, this.mat); m.frustumCulled = false; m.position.y = -3; this.scene.add(m); this.far = m;
  }
  makeIndex() {
    const c = this.cells, w = c + 3, I = []; for (let j = 0; j < w - 1; j++) for (let i = 0; i < w - 1; i++) { const a = j * w + i, b = a + 1, d = a + w, e = d + 1; I.push(a, d, b, b, d, e); } this.index = new THREE.BufferAttribute(new Uint16Array(I), 1);
  }
  build(n) {
    const c = this.cells, w = c + 3, cs = n.size / c, W2 = w + 2, H = new Float32Array(W2 * W2), E = new Float32Array(W2 * W2), o = {}, can = cs > 7 ? 9 : cs > 3.5 ? 4 : 0;
    for (let j = 0; j < W2; j++) for (let i = 0; i < W2; i++) {
      const x = n.x + clamp(i - 2, -1, c + 1) * cs, z = n.z + clamp(j - 2, -1, c + 1) * cs; let h = this.H(x, z, cs, o);
      if (can && h > 24) h += can * smooth(4 + cs * .5, 16 + cs, o.e) * (.45 + 1.1 * noise(x * .09, z * .09)); H[j * W2 + i] = h; E[j * W2 + i] = o.e;
    }
    const P = new Float32Array(w * w * 3), N = new Float32Array(w * w * 3), A = new Float32Array(w * w); let lo = 1e9, hi = -1e9;
    for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) {
      const sk = i === 0 || j === 0 || i === w - 1 || j === w - 1, ci = clamp(i, 1, c + 1), cj = clamp(j, 1, c + 1), k = (cj + 1) * W2 + ci + 1, v = j * w + i, h = H[k]; lo = Math.min(lo, h); hi = Math.max(hi, h);
      P[v * 3] = (ci - 1) * cs; P[v * 3 + 1] = sk ? h - cs * 1.2 - 1 : h; P[v * 3 + 2] = (cj - 1) * cs; const nx = H[k - 1] - H[k + 1], nz = H[k - W2] - H[k + W2], ny = 2 * cs, l = Math.hypot(nx, ny, nz); N[v * 3] = nx / l; N[v * 3 + 1] = ny / l; N[v * 3 + 2] = nz / l; A[v] = E[k];
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('aE', new THREE.BufferAttribute(A, 1)); g.setIndex(this.index);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(n.size / 2, (lo + hi) / 2, n.size / 2), Math.hypot(n.size * .71, (hi - lo) / 2 + cs * 2));
    const m = new THREE.Mesh(g, this.mat); m.position.set(n.x, 0, n.z); m.receiveShadow = cs < 5; m.visible = false; m.matrixAutoUpdate = false; m.updateMatrix(); this.group.add(m); n.mesh = m; n.cy = (lo + hi) / 2;
  }
  node(l, i, j) { const k = l + '_' + i + '_' + j; let n = this.nodes.get(k); if (!n) { const size = this.base * 2 ** l; n = { k, l, i, j, size, x: i * size, z: j * size, used: 0, want: 0 }; this.nodes.set(k, n); } n.used = this.frame; return n; }
  update(cam, budget = 5) {
    this.frame = (this.frame || 0) + 1; for (const n of this.shown || []) n.mesh.visible = false; this.shown = []; this.want = [];
    const f = this.q.lod, go = n => {
      const dx = Math.max(n.x - cam.x, 0, cam.x - n.x - n.size), dz = Math.max(n.z - cam.z, 0, cam.z - n.z - n.size), d = Math.hypot(dx, dz, (cam.y - (n.cy ?? cam.y)) * .6);
      if (n.l > 0 && d < n.size * f) { const k = []; let ok = true; for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) { const c = this.node(n.l - 1, n.i * 2 + a, n.j * 2 + b); k.push(c); if (!c.mesh) { ok = false; this.want.push([d / n.size + n.l * -.3, c]); } } if (ok || !n.mesh) { if (ok) return k.forEach(go); } }
      if (n.mesh) { n.mesh.visible = true; this.shown.push(n); } else this.want.push([-99, n]);
    };
    for (const [i, j] of this.roots) go(this.node(this.levels - 1, i, j));
    this.want.sort((a, b) => a[0] - b[0]); const t0 = performance.now(); let done = 0; for (const [, n] of this.want) { if (!n.mesh) { this.build(n); done++; } if (performance.now() - t0 > budget) break; }
    if (this.frame % 240 === 0) for (const [k, n] of this.nodes) if (n.used < this.frame - 600 && n.mesh) { this.group.remove(n.mesh); n.mesh.geometry.dispose(); this.nodes.delete(k); }
    return this.want.length - done;
  }
}

// ---- Road surface, kerbs, furniture, buildings -------------------------
const U = (o = {}) => new THREE.MeshStandardMaterial({ roughness: .85, metalness: 0, ...o });
export function buildRoad(road, ter, scene, q, atmos) {
  const mats = {}, N = G.uNoise;
  const asphalt = mats.asphalt = new THREE.MeshStandardMaterial({ roughness: .9, metalness: 0, envMapIntensity: .5 });
  asphalt.onBeforeCompile = s => {
    Object.assign(s.uniforms, { uNoise: N, uWet: G.uWet, uTime: G.uTime });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aR; varying vec4 vR; varying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvR=aR; vW=(modelMatrix*vec4(position,1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uNoise; uniform float uWet,uTime; varying vec4 vR; varying vec3 vW; float gRough; vec3 gN;')
      .replace('#include <map_fragment>', `
      float x=vR.x, sm=vR.y, hw=vR.z, vil=vR.w; float dc=length(vW-cameraPosition);
      vec4 n1=texture2D(uNoise,vW.xz*.09), n2=texture2D(uNoise,vW.xz*.9), n3=texture2D(uNoise,vW.xz*4.3), n4=texture2D(uNoise,vec2(x*.12,sm*.011));
      vec3 col=mix(vec3(.070,.071,.078),vec3(.125,.123,.128),n1.r*.6+n4.r*.5); col*=mix(.72,1.28,n3.b*(1.-smoothstep(12.,60.,dc))+.5*smoothstep(12.,60.,dc));
      float tr=exp(-pow((abs(abs(x)-1.6)-.72)/.26,2.)); col*=mix(1.,.86,tr); float oil=exp(-pow((abs(x)-1.6)/.22,2.)); col*=mix(1.,.90,oil*n1.g);
      float patchy=smoothstep(.70,.72,texture2D(uNoise,floor(vec2(x*.55,sm*.12))*.173).r); col=mix(col,col*.70,patchy*.8);
      float cr=abs(texture2D(uNoise,vW.xz*.16).g-.5); cr=min(cr,abs(texture2D(uNoise,vW.zx*.21+.4).r-.5)*1.3); float crack=smoothstep(.012,.0,cr)*smoothstep(.5,.68,n1.b*.0+n1.g)*(1.-smoothstep(15.,45.,dc)); col*=1.-crack*.6;
      float fw=max(fwidth(x),.004); float ax=abs(x);
      #define LN(c,w) (smoothstep((w)+fw,(w)-fw,abs(ax-(c)))*min(1.,(w)/fw*1.2))
      float wear=smoothstep(.16,.42,n2.r*.6+n1.g*.5); float dbl=LN(.12,.055)*(1.-vil)+smoothstep(.06+fw,.06-fw,ax)*step(fract(sm/8.),.45)*vil; col=mix(col,vec3(.80,.80,.78),dbl*wear*.92);
      float edg=LN(hw-.22,.05)*smoothstep(.36,.62,n1.r+n2.g*.35); col=mix(col,vec3(.66,.43,.06),edg*.8*(1.-vil));
      float ed=hw-ax; float lit=smoothstep(.75,.0,ed+ (n2.g-.5)*.9+(n1.r-.5)*.9); vec3 leaf=mix(vec3(.15,.075,.028),vec3(.34,.17,.062),n3.r*n2.b+.2); 
      float scat=smoothstep(.93,.97,texture2D(uNoise,vW.xz*6.1).r*.55+n2.b*.25+n1.g*.35)*(1.-vil)*(1.-smoothstep(20.,50.,dc)); col=mix(col,leaf,clamp(lit*(1.-vil*.6)*.9+scat*.9,0.,1.));
      float pud=smoothstep(.60,.72,n1.r*.7+n4.g*.35+ smoothstep(1.4,.0,ed)*.12)*uWet; float wetf=uWet*(1.-lit*.5);
      col*=mix(1.,.52,wetf); gRough=mix(.93,.42,wetf); gRough=mix(gRough,.05,pud); 
      vec2 rp=vec2(texture2D(uNoise,vW.xz*1.3+uTime*.11).r-.5,texture2D(uNoise,vW.zx*1.1-uTime*.13).g-.5)*pud*uWet*.12;
      gN=vec3(n3.r-.5+(n2.r-.5)*.5,0.,n3.g-.5+(n2.g-.5)*.5)*.32*(1.-pud)*(1.-smoothstep(10.,70.,dc))+vec3(rp.x,0.,rp.y);
      diffuseColor.rgb=col;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=gRough;').replace('#include <normal_fragment_maps>', 'normal=normalize(normal+(viewMatrix*vec4(gN,0.)).xyz);');
  }; atmos.useEnv(asphalt);
  const kerb = mats.kerb = new THREE.MeshStandardMaterial({ roughness: .85 });
  kerb.onBeforeCompile = s => {
    Object.assign(s.uniforms, { uNoise: N, uWet: G.uWet });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aR; varying vec4 vR; varying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvR=aR; vW=(modelMatrix*vec4(position,1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uNoise; uniform float uWet; varying vec4 vR; varying vec3 vW;').replace('#include <map_fragment>', `
      vec4 n=texture2D(uNoise,vec2(vR.y*.23,vR.x*.7)), m=texture2D(uNoise,vec2(vR.y*.9,vR.x*2.1)); float w=fwidth(vR.y)/1.2; float p=abs(fract(vR.y/2.4)*2.-1.); float st=smoothstep(.5-w,.5+w,p);
      vec3 col=mix(vec3(.030,.030,.032),vec3(.66,.43,.045),st); vec3 conc=mix(vec3(.20,.19,.17),vec3(.34,.33,.30),n.g); col=mix(col,conc,smoothstep(.52,.74,n.r*.7+m.r*.35)); col=mix(col,vec3(.05,.075,.025),smoothstep(.50,.78,n.g*.8+(1.-vR.x)*.22)*.85); 
      float j=smoothstep(.02+w,.0,abs(fract(vR.y/6.)-.5)*6.-2.97); col*=mix(.6,1.,1.-smoothstep(.0,.03,.03-abs(fract(vR.y/6.)*6.-.0))); col*=mix(1.,.62,uWet); diffuseColor.rgb=col*vR.z;`);
  };
  // cross-section ribbons, split in ~120 m pieces for culling
  const n = road.n; road.rows = new Float32Array(n * 7); const SEG = 40, cap = q.shadow > 0, group = new THREE.Group(); scene.add(group); road.kind = new Uint8Array(n * 2);
  const o = {}, side = (i, sg) => { const s = i * road.step, p = road.at(s, o), w = sg < 0 ? p.wl : p.wr, d = sg * (w + 11), h = ter.dem(p.x - p.tz * d, p.z + p.tx * d); return h - p.y; };
  const drop = [-1, 1].map(sg => { const a = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = side(i, sg); const b = new Float32Array(n); for (let i = 0; i < n; i++) { let t = 0, c = 0; for (let j = Math.max(0, i - 8); j <= Math.min(n - 1, i + 8); j++) { t += a[j]; c++; } b[i] = t / c; } return b; }); road.drop = drop;
  const pt = (i, d, y) => { const b = road.B[i]; return [road.X[i] - road.TZ[i] * d, road.Y[i] - d * b - .012 * Math.min(Math.abs(d), 4) + y, road.Z[i] + road.TX[i] * d]; };
  for (let a = 0; a < n - 1; a += SEG) {
    const e = Math.min(n - 1, a + SEG), P = [], R = [], I = [], kP = [], kR = [], kI = [];
    for (let i = a; i <= e; i++) {
      const s = i * road.step, wl = road.WL[i], wr = road.WR[i], vil = 1 - smooth(980, 1080, s), hl = Math.max(3.25, wl - (vil > .5 ? 2.4 : .7)), hr = Math.max(3.25, wr - (vil > .5 ? 2.4 : .7)), row = [-wl - .15, -hl, -hl * .5, 0, hr * .5, hr, wr + .15];
      row.forEach((d, j) => { road.rows[i * 7 + j] = d; P.push(...pt(i, d, LIFT)); R.push(d, s, d < 0 ? hl : hr, vil); if (i < e && j < 6) { const v = (i - a) * 7 + j; I.push(v, v + 1, v + 7, v + 1, v + 8, v + 7); } });
      [-1, 1].forEach((sg, q2) => {
        const low = drop[q2][i], par = vil > .5 ? .16 : lerp(.24, .66, smooth(1.2, -1.2, low)), w = sg < 0 ? wl : wr, th = .24, end = s < 6 || s > road.len - 4 ? .01 : 1;
        [[w - .02, -.05, .1], [w, par * end, .85], [w + .04, par * end + .03, 1], [w + th, par * end + .03, 1], [w + th + .04, par * end, .8], [w + th + .06, -.9, .1]].forEach(([d, y, v]) => { kP.push(...pt(i, sg * d, y)); kR.push(v, s + q2 * 1.2, 1, 0); });
        if (i < e) for (let j = 0; j < 5; j++) { const v = (i - a) * 12 + q2 * 6 + j, u = v + 12; if (sg > 0) kI.push(v, v + 1, u, v + 1, u + 1, u); else kI.push(v, u, v + 1, v + 1, u, u + 1); }
      });
    }
    const mk = (p, r, ix, m, ns) => { let g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('aR', new THREE.Float32BufferAttribute(r, 4)); g.setIndex(ix); if (ns) g = g.toNonIndexed(); g.computeVertexNormals(); const me = new THREE.Mesh(g, m); me.receiveShadow = true; group.add(me); return me; };
    mk(P, R, I, asphalt); mk(kP, kR, kI, kerb, true).castShadow = cap;
  }
  return { mats, group };
}

function signTex(kind) {
  return tex(256, 256, (c, w) => {
    const ctr = (t, y, f, col = '#111') => { c.font = f; c.fillStyle = col; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(t, w / 2, y); };
    if (kind[0] === '>' || kind[0] === '<') { c.fillStyle = '#f7b500'; c.fillRect(0, 0, w, w); c.fillStyle = '#111'; c.lineWidth = 0; c.save(); if (kind[0] === '<') { c.translate(w, 0); c.scale(-1, 1); } c.beginPath(); c.moveTo(60, 20); c.lineTo(130, 20); c.lineTo(205, 128); c.lineTo(130, 236); c.lineTo(60, 236); c.lineTo(135, 128); c.fill(); c.restore(); }
    else if (kind[0] === 'w') { c.translate(128, 128); c.rotate(Math.PI / 4); c.fillStyle = '#111'; c.fillRect(-88, -88, 176, 176); c.fillStyle = '#f7b500'; c.fillRect(-80, -80, 160, 160); c.rotate(-Math.PI / 4); c.strokeStyle = '#111'; c.fillStyle = '#111'; c.lineWidth = 15; c.lineJoin = 'round'; c.beginPath(); if (kind === 'wbend') { c.moveTo(-15, 62); c.lineTo(-15, 25); c.lineTo(22, 0); c.lineTo(-15, -28); c.lineTo(-15, -45); c.stroke(); c.beginPath(); c.moveTo(-40, -36); c.lineTo(10, -36); c.lineTo(-15, -70); c.fill(); } else { c.moveTo(-60, 34); c.lineTo(60, 34); c.lineTo(60, -24); c.fill(); c.font = '700 34px sans-serif'; c.textAlign = 'center'; c.fillText('16%', -14, -14); } }
    else if (kind[0] === 'r') { c.fillStyle = '#d5121e'; c.beginPath(); c.arc(128, 128, 122, 0, 7); c.fill(); c.fillStyle = '#fff'; c.beginPath(); c.arc(128, 128, 94, 0, 7); c.fill(); if (kind === 'rhorn') { c.fillStyle = '#111'; c.beginPath(); c.moveTo(62, 118); c.lineTo(110, 112); c.lineTo(180, 88); c.lineTo(180, 168); c.lineTo(110, 144); c.lineTo(62, 138); c.fill(); c.strokeStyle = '#d5121e'; c.lineWidth = 16; c.beginPath(); c.moveTo(60, 60); c.lineTo(196, 196); c.stroke(); } else ctr(kind.slice(1), 134, '800 104px sans-serif'); }
    else { c.fillStyle = '#f4f4f0'; c.fillRect(48, 0, 160, 256); c.fillStyle = '#0a5c36'; c.fillRect(48, 0, 160, 74); ctr('252', 40, '800 50px sans-serif', '#fff'); ctr('KM', 116, '700 44px sans-serif'); ctr(kind.slice(1), 190, '800 90px sans-serif'); }
  });
}
export function boardTex(lines, bg = '#0a5c36', fg = '#fff', w = 1024, h = 256) {
  return tex(w, h, c => { c.fillStyle = bg; c.fillRect(0, 0, w, h); c.strokeStyle = fg; c.lineWidth = 8; c.strokeRect(14, 14, w - 28, h - 28); c.fillStyle = fg; c.textAlign = 'center'; c.textBaseline = 'middle'; lines.forEach(([t, s], i) => { c.font = `700 ${s}px Figtree, sans-serif`; c.fillText(t, w / 2, h * (i + 1) / (lines.length + 1) + (i - .5 * (lines.length - 1)) * 6, w - 60); }); });
}
export function buildProps(road, ter, scene, q) {
  const grp = new THREE.Group(); scene.add(grp); const r = rng(5), o = {}, up = new THREE.Vector3(0, 1, 0), clear = []; const lamps = [];
  const place = (s, d) => { const p = road.at(s, o); return { x: p.x - p.tz * d, z: p.z + p.tx * d, yaw: Math.atan2(p.tx, p.tz), y: 0, p }; };
  const add = (g, m, x, y, z, ry = 0, sh = true) => { const e = new THREE.Mesh(g, m); e.position.set(x, y, z); e.rotation.y = ry; e.castShadow = e.receiveShadow = sh; grp.add(e); return e; };
  // signs, instanced by texture
  const S = new Map(), sign = (k, s, d, face, size = .75, h = 2.1) => (S.get(k) || S.set(k, []).get(k)).push([s, d, face, size, h]);
  let last = -99; for (let i = 6; i < road.n - 6; i++) { const k = road.K[i], s = i * 3; if (Math.abs(k) > 1 / 26 && s - last > 9 && s > 1100) { last = s; const out = k > 0 ? -1 : 1, w = out < 0 ? road.WL[i] : road.WR[i]; sign(k > 0 ? '>' : '<', s, out * (w + .5), 1, .62, 1.25); sign(k > 0 ? '<' : '>', s + 1.5, out * (w + .5), -1, .62, 1.25); } }
  for (let k = 1; k <= 12; k++) sign('m' + k, k * 1000, -(road.at(k * 1000, o).wl + .6), 1, .6, .9);
  [[1130, 'rhorn'], [1160, 'r60'], [1240, 'wsteep'], [1420, 'wbend'], [2600, 'wbend'], [3600, 'wsteep'], [4700, 'r40'], [5600, 'wbend'], [7000, 'wsteep'], [8200, 'wbend'], [9450, 'r40'], [10300, 'wbend'], [11500, 'wsteep']].forEach(([s, k]) => sign(k, s, -(road.at(s, o).wl + .7), 1, .8, 2.2));
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), V2 = new THREE.Vector3(1, 1, 1), poles = [];
  for (const [k, l] of S) {
    const g = k[0] === 'r' ? new THREE.CircleGeometry(.5, 28) : k[0] === 'w' ? new THREE.CircleGeometry(.62, 4) : new THREE.PlaneGeometry(1, 1); if (k[0] === 'r' || k[0] === 'w') { const uv = g.attributes.uv; if (k[0] === 'w') for (let i = 0; i < uv.count; i++) uv.setXY(i, .5 + g.attributes.position.getX(i) * .8, .5 + g.attributes.position.getY(i) * .8); }
    const m = new THREE.InstancedMesh(g, U({ map: signTex(k), roughness: .45, side: THREE.DoubleSide, transparent: false, alphaTest: .4 }), l.length); l.forEach(([s, d, f, z, h], i) => { const p = place(s, d); const y = road.height(s, Math.sign(d) * 4) - .1; Q.setFromAxisAngle(up, p.yaw + (f > 0 ? Math.PI : 0)); m.setMatrixAt(i, M.compose(V.set(p.x, y + h, p.z), Q, V2.set(z, z, z))); poles.push([p.x + p.p.tx * .04 * f, y, p.z + p.p.tz * .04 * f, h + z * .3]); }); m.computeBoundingSphere(); m.castShadow = q.shadow > 0; grp.add(m);
  }
  const pole = new THREE.InstancedMesh(new THREE.CylinderGeometry(.032, .032, 1, 6).translate(0, .5, 0), U({ color: 0x8b8f92, metalness: .5, roughness: .5 }), poles.length); poles.forEach((p, i) => pole.setMatrixAt(i, M.compose(V.set(p[0], p[1], p[2]), Q.identity(), V2.set(1, p[3], 1)))); pole.computeBoundingSphere(); grp.add(pole);
  // timber utility poles with sagging wires (right-hand side)
  const up1 = [], wires = []; let pv = null;
  for (let s = 60; s < road.len - 40; s += 46) { const p0 = road.at(s, o), d = -(p0.wl + 1.5), p = place(s, d), y = ter.H(p.x, p.z), H = 8.6; up1.push([p.x, y, p.z, p.yaw]); const top = [-.7, 0, .7].map(a => [p.x - p.p.tz * a, y + H - .25, p.z + p.p.tx * a]); if (pv) top.forEach((t, i) => { const a = pv[i]; for (let k = 0; k < 8; k++) for (const e of [k / 8, (k + 1) / 8]) wires.push(lerp(a[0], t[0], e), lerp(a[1], t[1], e) - 1.1 * 4 * e * (1 - e), lerp(a[2], t[2], e)); }); pv = top; }
  const pg = mergeGeometries([new THREE.CylinderGeometry(.11, .16, 9, 8).translate(0, 4.1, 0), new THREE.BoxGeometry(1.7, .1, .1).translate(0, 8.25, 0)]), pm = new THREE.InstancedMesh(pg, U({ color: 0x5c4a3a }), up1.length); up1.forEach((p, i) => pm.setMatrixAt(i, M.compose(V.set(p[0], p[1], p[2]), Q.setFromAxisAngle(up, p[3]), V2.set(1, 1, 1)))); pm.castShadow = true; pm.computeBoundingSphere(); grp.add(pm);
  const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(wires, 3)); grp.add(new THREE.LineSegments(wg, new THREE.LineBasicMaterial({ color: 0x15171a })));
  // boulders on the cut side
  const bg = new THREE.IcosahedronGeometry(1, 3), bp = bg.attributes.position; for (let i = 0; i < bp.count; i++) { V.fromBufferAttribute(bp, i); const f = .72 + .5 * fbm(V.x * 1.7 + 9, V.y * 1.7 + V.z * 1.9, 4); V.multiplyScalar(f); bp.setXYZ(i, V.x * 1.2, V.y * .85, V.z); } bg.computeVertexNormals();
  const bl = []; for (let s = 1200; s < road.len - 80; s += 7) { const i = Math.round(s / 3), sd = road.drop[0][i] > road.drop[1][i] ? 0 : 1; if (road.drop[sd][i] > 1.5 && noise(s * .013, 3) > .56 && r() < .75) { const sg = sd ? 1 : -1, w = sd ? road.WR[i] : road.WL[i], z = .5 + r() * r() * 2.6, p = place(s, sg * (w + 1 + z * .8 + r() * 4)); bl.push([p.x, ter.H(p.x, p.z) + z * .15, p.z, z]); clear.push([p.x, p.z, z]); } }
  const bm = new THREE.InstancedMesh(bg, U({ color: 0x9a948a, roughness: .95, map: tex(256, 256, (c, w) => { c.fillStyle = '#a9a398'; c.fillRect(0, 0, w, w); for (let i = 0; i < 2600; i++) { const g = r() * 90 + 70; c.fillStyle = `rgba(${g},${g * .97},${g * .88},.35)`; c.fillRect(r() * w, r() * w, r() * 14, r() * 5); } for (let i = 0; i < 40; i++) { c.fillStyle = `rgba(52,66,30,${r() * .35})`; c.beginPath(); c.arc(r() * w, r() * w, r() * 34, 0, 7); c.fill(); } }, { repeat: true }) }), bl.length); bl.forEach((b, i) => { Q.setFromEuler(new THREE.Euler(r() * .6, r() * 6, r() * .6)); bm.setMatrixAt(i, M.compose(V.set(b[0], b[1], b[2]), Q, V2.setScalar(b[3]))); }); bm.castShadow = bm.receiveShadow = true; bm.computeBoundingSphere(); grp.add(bm);
  // buildings from real footprints
  const wallT = tex(256, 128, (c, w, h) => { c.fillStyle = '#fff'; c.fillRect(0, 0, w, h); c.fillStyle = 'rgba(0,0,0,.07)'; for (let i = 0; i < 60; i++) c.fillRect(r() * w, h * .6 + r() * h * .4, r() * 40, 3); for (const x of [26, 154]) { c.fillStyle = '#e8e8e4'; c.fillRect(x - 5, 26, 86, 60); c.fillStyle = '#28323a'; c.fillRect(x, 31, 76, 50); c.fillStyle = '#e8e8e4'; for (let i = 1; i < 4; i++) c.fillRect(x + i * 19 - 1, 31, 3, 50); } }, { repeat: true });
  const roofT = tex(128, 128, (c, w) => { c.fillStyle = '#fff'; c.fillRect(0, 0, w, w); for (let y = 0; y < w; y += 12) { c.fillStyle = 'rgba(0,0,0,.28)'; c.fillRect(0, y, w, 3); c.fillStyle = 'rgba(0,0,0,.1)'; for (let x = (y / 12 % 2) * 8; x < w; x += 16) c.fillRect(x, y, 2, 12); } }, { repeat: true });
  const W = [], RF = [], tint = (g, c) => { const a = new Float32Array(g.attributes.position.count * 3); for (let i = 0; i < a.length; i += 3) { a[i] = c.r; a[i + 1] = c.g; a[i + 2] = c.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
  const house = (x, z, w, l, yaw, h, wc, rc, over = .7, y0) => {
    const y = y0 ?? Math.min(ter.H(x, z), ter.H(x + w * .3, z), ter.H(x - w * .3, z + l * .3)), g = new THREE.BoxGeometry(w, h + 3, l); const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) { const f = i < 8 ? l : w; uv.setXY(i, uv.getX(i) * Math.max(1, Math.round(f / 6)), uv.getY(i) * (h + 3) / 3.1); } g.translate(0, h / 2 - 1.5, 0); g.rotateY(-yaw); g.translate(x, y, z); W.push(tint(g, new THREE.Color(wc)));
    const a = w / 2 + over, b = l / 2 + over, rh = Math.min(a, b) * .52, rd = a > b ? [a - b * .9, 0] : [0, b - a * .9], vs = [[-a, 0, -b], [a, 0, -b], [a, 0, b], [-a, 0, b], [-rd[0], rh, -rd[1]], [rd[0], rh, rd[1]]], f = a > b ? [[0, 4, 1], [1, 4, 5], [1, 5, 2], [2, 5, 3], [3, 5, 4], [3, 4, 0]] : [[0, 4, 1], [1, 4, 5], [1, 5, 2], [2, 5, 3], [3, 5, 4], [3, 4, 0]], p = [], u = []; f.forEach(t => t.forEach(i => { p.push(...vs[i]); u.push((vs[i][0] + vs[i][2]) * .35, vs[i][1] * .8); })); const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); rg.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); rg.computeVertexNormals(); rg.rotateY(-yaw); rg.translate(x, y + h, z); RF.push(tint(rg, new THREE.Color(rc))); clear.push([x, z, Math.hypot(w, l) / 2 + 2.5]);
  };
  // true if a building (roof overhang included) stays off every stretch of road, not only the one it was measured from: the road doubles back
  const offRoad = (x, z, w, l, yaw, gap = 1.6) => { const c = Math.cos(yaw), n = Math.sin(yaw), W2 = w / 2 + .7, L2 = l / 2 + .7; for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) { const a = W2 * i / 4, b = L2 * j / 4, q = road.project(x + a * c - b * n, z + a * n + b * c), e = road.at(q.s, {}); if (Math.abs(q.d) < (q.d < 0 ? e.wl : e.wr) + gap) return false; } return true; };
  const wc = ['#e9e4d6', '#dfe6e3', '#ead9bd', '#cfdcc9', '#e6ccc0', '#c9d4de'], rc = ['#9a4a34', '#7b3a2c', '#6c7378', '#4f6a78', '#8a5a40'];
  for (const [x, z, w, l, a] of road.buildings) { const q1 = road.project(x, z), wd = q1.d < 0 ? road.at(q1.s, o).wl : o.wr, up2 = q1.s > 8000; const need = wd + Math.min(w, l) / 2 + 1.4; if (Math.abs(q1.d) < need) continue; house(x, z, w, l, a, w * l > 300 ? 6.4 : 3.4 + r() * .8, up2 ? '#ece6d8' : wc[r() * 6 | 0], up2 ? '#a34a32' : rc[r() * 5 | 0]); }
  // Forestry museum: dark timber house behind a plum wall and mint planters, as in the footage
  { const s = 7875, p = place(s, 26); house(p.x, p.z, 11, 20, -p.yaw + Math.PI / 2 * 0, 5.4, '#4a3530', '#3a2a28', 1.4, road.height(s, 10) + .4); const wm = U({ color: 0x5a2f3a }), mint = U({ color: 0x9fd8b8 }); for (let k = -24; k <= 24; k += 4) { const a = place(s + k, 15.2); add(new THREE.BoxGeometry(.35, 2, .5), wm, a.x, road.height(s + k, 12) + .8, a.z, a.yaw); add(new THREE.BoxGeometry(.18, 1.1, 3.6), k % 8 ? wm : mint, a.x + a.p.tx * 2, road.height(s + k, 12) + .5, a.z + a.p.tz * 2, a.yaw); } clear.push([p.x, p.z, 16]); }
  // resort block
  { const s = 9640; [[-40, 30, 26, 10], [2, 33, 30, 11], [42, 29, 18, 9]].forEach(([ds, d, l, w]) => { const p = place(s + ds, d); house(p.x, p.z, w, l, -p.yaw, 6.6, '#efe9da', '#b04f33', 1.2, road.height(s + ds, 12) + .3); });
    const train = new THREE.Group(), red = U({ color: 0x5e1214, roughness: .35, metalness: .3 }), gold = U({ color: 0xb98a2c, roughness: .3, metalness: .8 }), blk = U({ color: 0x14100f, roughness: .4 }), bx = (m, w, h, l, x, y, z) => { const e = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), m); e.position.set(x, y, z); e.castShadow = true; train.add(e); };
    const cy = (m, r1, l, x, y, z, rx = 0, rz = 0) => { const e = new THREE.Mesh(new THREE.CylinderGeometry(r1, r1, l, 18), m); e.position.set(x, y, z); e.rotation.set(rx, 0, rz); e.castShadow = true; train.add(e); };
    bx(red, 1.7, .5, 4.6, 0, .75, 0); cy(blk, .62, 2.4, 0, 1.55, 1.1, Math.PI / 2); cy(gold, .64, .12, 0, 1.55, 2.25, Math.PI / 2); cy(gold, .64, .1, 0, 1.55, .6, Math.PI / 2); cy(blk, .17, 1.2, 0, 2.6, 1.8); cy(gold, .27, .16, 0, 3.2, 1.8); bx(red, 1.7, .9, 1.6, 0, 1.4, -1.1); bx(blk, 1.95, .12, 2, 0, 2.95, -1.1); [[-.8, -.4], [.8, -.4], [-.8, -1.85], [.8, -1.85]].forEach(([x, z]) => bx(gold, .08, 1.2, .08, x, 2.4, z)); [[.8, 1.5], [.8, .4], [.8, -1.2]].forEach(([x, z]) => [-1, 1].forEach(k => cy(gold, .38, .1, x * k, .42, z, 0, Math.PI / 2)));
    for (const z0 of [-5.2, -9.8]) { bx(red, 1.7, .55, 4, 0, .8, z0); bx(blk, 1.9, .1, 4.2, 0, 2.7, z0); for (let k = -1.7; k < 2; k += 1.1) { bx(U({ color: 0xa31a1c }), 1.5, .5, .5, 0, 1.3, z0 + k); [-.82, .82].forEach(x => bx(gold, .07, 1.7, .07, x, 1.85, z0 + k)); } }
    const p = place(s + 20, 13.2); train.position.set(p.x, road.height(s + 20, 13.2) + .02, p.z); train.rotation.y = p.yaw + Math.PI; grp.add(train);
    // glass skywalk with arch
    const sk = place(s - 58, -13), gl = new THREE.MeshPhysicalMaterial({ color: 0xbfe0e6, transparent: true, opacity: .28, roughness: .05 }), st = U({ color: 0xdfe3e6, metalness: .7, roughness: .3 }), y = road.height(s - 58, 0) + .5, g = new THREE.Group(), b2 = (m, w, h, l, x, yy, z) => { const e = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), m); e.position.set(x, yy, z); g.add(e); }; b2(st, 16, .16, 3, 0, 0, 0); b2(gl, 16, 1.1, .05, 0, .65, 1.5); b2(gl, 16, 1.1, .05, 0, .65, -1.5); b2(st, 16, .06, .08, 0, 1.22, 1.5); b2(st, 16, .06, .08, 0, 1.22, -1.5); for (const x of [-7, 0, 7]) b2(st, .3, 16, .3, x, -8, 0); for (let i = 0; i < 3; i++) { const t = new THREE.Mesh(new THREE.TorusGeometry(1.7, .07, 8, 24, Math.PI), st); t.position.set(-6 + i * 1.4, 1.1, 0); t.rotation.y = Math.PI / 2; g.add(t); } g.position.set(sk.x, y, sk.z); g.rotation.y = sk.yaw; grp.add(g); clear.push([sk.x, sk.z, 11]); }
  // summit telecom masts
  { const ends = [[-16, 22, 62], [10, 24, 46], [18, -20, 38]], masts = ends.map(([ds, d]) => { const p = place(road.len - 24 + ds, d); return [p.x, p.z]; }), bm2 = [U({ color: 0xc2281e, roughness: .5 }), U({ color: 0xe8e8e8, roughness: .5 })], gs = [[], []], v1 = new THREE.Vector3(), v3 = new THREE.Vector3(), bar = (k, a, b, t) => { v1.set(...a); v3.set(...b); const l = v1.distanceTo(v3), g = new THREE.BoxGeometry(t, l, t); Q.setFromUnitVectors(up, v3.clone().sub(v1).normalize()); g.applyMatrix4(M.compose(v1.clone().add(v3).multiplyScalar(.5), Q, V2.set(1, 1, 1))); gs[k].push(g); };
    ends.forEach(([ds, d, H]) => { const p = place(road.len - 24 + ds, d), y = ter.H(p.x, p.z) - .5; clear.push([p.x, p.z, 7]); const nS = Math.round(H / 4); for (let i = 0; i < nS; i++) { const t0 = i / nS, t1 = (i + 1) / nS, w0 = lerp(2.6, .5, t0), w1 = lerp(2.6, .5, t1), c = [[-1, -1], [1, -1], [1, 1], [-1, 1]], k = (i / 2 | 0) % 2; c.forEach((a, j) => { const b = c[(j + 1) % 4], A = [p.x + a[0] * w0, y + t0 * H, p.z + a[1] * w0], B = [p.x + a[0] * w1, y + t1 * H, p.z + a[1] * w1], D = [p.x + b[0] * w1, y + t1 * H, p.z + b[1] * w1]; bar(k, A, B, .16); bar(k, A, D, .08); bar(k, B, D, .08); }); }
      for (const f of [.55, .72, .84]) for (const a of [0, 2.2, 4]) { const di = new THREE.Mesh(new THREE.SphereGeometry(.9, 16, 8, 0, 6.3, 0, 1.1), bm2[1]); di.position.set(p.x + Math.cos(a) * 1.5, y + H * f, p.z + Math.sin(a) * 1.5); di.lookAt(p.x + Math.cos(a) * 9, y + H * f, p.z + Math.sin(a) * 9); di.rotateX(-Math.PI / 2); grp.add(di); }
      const bl2 = new THREE.Mesh(new THREE.SphereGeometry(.35, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff2010 })); bl2.position.set(p.x, y + H + .4, p.z); grp.add(bl2); lamps.push({ blink: bl2 }); // equipment hut: the closest spot to the mast that is clear of the road, the masts and the other buildings
      let best = null; for (let g = 7.5; g < 34 && !best; g += 1.5) for (let k = 0; k < 24; k++) { const a = p.yaw + k * Math.PI / 12, hx = p.x + Math.sin(a) * g, hz = p.z + Math.cos(a) * g; if (masts.some(m => Math.hypot(m[0] - hx, m[1] - hz) < 7.4) || clear.some(c => c[2] > 5.5 && !masts.some(m => m[0] === c[0] && m[1] === c[1]) && Math.hypot(c[0] - hx, c[1] - hz) < c[2] + 4) || Math.abs(ter.H(hx, hz) - ter.H(p.x, p.z)) > 3 || !offRoad(hx, hz, 5, 7, -p.yaw)) continue; best = [hx, hz]; break; }
      if (best) house(best[0], best[1], 5, 7, -p.yaw, 3.2, '#dad7cd', '#747b80'); }); gs.forEach((g, k) => { const m = new THREE.Mesh(mergeGeometries(g), bm2[k]); m.castShadow = true; grp.add(m); }); }
  const wm = U({ map: wallT, vertexColors: true, roughness: .9 }), rm = U({ map: roofT, vertexColors: true, roughness: .8, side: THREE.DoubleSide }); for (const [l, m] of [[W, wm], [RF, rm]]) { const g = mergeGeometries(l); const e = new THREE.Mesh(g, m); e.castShadow = e.receiveShadow = true; grp.add(e); }
  wm.emissiveMap = tex(256, 128, (c, w, h) => { c.fillStyle = '#000'; c.fillRect(0, 0, w, h); c.fillStyle = '#ffb765'; c.fillRect(26, 31, 76, 50); }, { repeat: true }); wm.emissive = new THREE.Color(1, 1, 1);
  // arches: start gate and finish
  const arch = (s, lines, bg) => { const p = road.at(s, {}), w = Math.max(p.wl, p.wr) + .9, y = road.height(s, 0), g = new THREE.Group(), pil = U({ color: 0xe9e4d6 }), dark = U({ color: 0x7a2620 }); for (const k of [-1, 1]) { const a = new THREE.Mesh(new THREE.BoxGeometry(.9, 6.4, .9), pil); a.position.set(k * w, 2.9, 0); a.castShadow = true; g.add(a); const b = new THREE.Mesh(new THREE.ConeGeometry(.95, .9, 4), dark); b.rotation.y = Math.PI / 4; b.position.set(k * w, 6.5, 0); g.add(b); } const bw = w * 2 + .6, tb = boardTex(lines, bg, '#fff', 1024, Math.round(1024 * 1.5 / bw)), bd = new THREE.Mesh(new THREE.BoxGeometry(bw, 1.5, .3), [dark, dark, dark, dark, U({ map: tb, roughness: .5 }), U({ map: tb, roughness: .5 })]); bd.position.y = 5.4; bd.castShadow = true; g.add(bd); g.position.set(p.x, y, p.z); g.rotation.y = Math.atan2(p.tx, p.tz); grp.add(g); };
  arch(60, [['JALAN GUNUNG JERAI', 62], ['Selamat datang  ·  Laluan 252  ·  12 km ke puncak', 30]], '#0a5c36'); arch(12000, [['PUNCAK GUNUNG JERAI', 62], ['1,177 m di jalan  ·  Tahniah!', 34]], '#1d3f91');
  // downhill finish: a chequered line and flags, 80 m short of the start gate so there is room to stop. Only shown in downhill races.
  const fin = new THREE.Group(); fin.visible = false; grp.add(fin); { const p = road.at(DOWN_END, {}), cv = document.createElement('canvas'); cv.width = 128; cv.height = 32; const x = cv.getContext('2d'); for (let i = 0; i < 16; i++) for (let k = 0; k < 4; k++) { x.fillStyle = (i + k) % 2 ? '#f4f4f0' : '#15171a'; x.fillRect(i * 8, k * 8, 8, 8); } const tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 8;
    const pos = [], uv = [], ix = [], n = 12, L = -p.wl + .15, W = p.wr - .15; for (let i = 0; i <= n; i++) for (const e of [-.8, .8]) { const d = lerp(L, W, i / n), q = road.at(DOWN_END + e, {}); pos.push(q.x - q.tz * d, road.height(DOWN_END + e, d) + .012, q.z + q.tx * d); uv.push(i / n, e > 0 ? 1 : 0); } for (let i = 0; i < n; i++) { const a = i * 2; ix.push(a, a + 2, a + 1, a + 1, a + 2, a + 3, a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => i % 3 === 1 ? 1 : 0), 3)); g.setIndex(ix); const m = new THREE.Mesh(g, U({ map: tx, roughness: .75, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })); m.receiveShadow = true; fin.add(m);
    for (const k of [-1, 1]) { const d = k < 0 ? -p.wl - .75 : p.wr + .75, P = new THREE.Mesh(new THREE.CylinderGeometry(.045, .055, 4.6, 10), U({ color: 0xdadfe2, roughness: .4, metalness: .5 })), y = road.height(DOWN_END, d); P.position.set(p.x - p.tz * d, y + 2.2, p.z + p.tx * d); P.castShadow = true; fin.add(P); const f = new THREE.PlaneGeometry(1.7, 1.05, 10, 1), a = f.attributes.position; for (let i = 0; i < a.count; i++) a.setZ(i, Math.sin((a.getX(i) + .85) * 3.6) * .09); f.computeVertexNormals(); const t2 = tx.clone(); t2.repeat.set(.5, 1.25); t2.wrapS = t2.wrapT = THREE.RepeatWrapping; const F = new THREE.Mesh(f, U({ map: t2, side: THREE.DoubleSide })); F.position.set(P.position.x + p.tz * -k * -.88, y + 3.9, P.position.z - p.tx * -k * -.88); F.rotation.y = Math.atan2(p.tx, p.tz); F.castShadow = true; fin.add(F); } }
  const ln = (s) => { const p = road.at(s, {}), t = tex(512, 64, (c, w, h) => { for (let i = 0; i < 32; i++) for (let j = 0; j < 4; j++) { c.fillStyle = (i + j) % 2 ? '#fff' : '#111'; c.fillRect(i * 16, j * 16, 16, 16); } }); const m = new THREE.Mesh(new THREE.PlaneGeometry(6.6, .9).rotateX(-Math.PI / 2), U({ map: t, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })); m.position.set(p.x, p.y + .025, p.z); m.rotation.order = 'YXZ'; m.rotation.y = Math.atan2(p.tx, p.tz); m.rotation.x = -Math.atan(p.g); m.receiveShadow = true; grp.add(m); }; ln(60); ln(12000);
  // street lamps in the village, resort and summit
  const lp = []; for (const [a, b] of [[80, 1080], [9480, 9760], [11900, 12050]]) for (let s = a; s < b; s += 44) { const p0 = road.at(s, o), p = place(s, p0.wr + .7); lp.push([p.x, road.height(s, 4), p.z, p.yaw]); }
  const lg = mergeGeometries([new THREE.CylinderGeometry(.06, .09, 7, 8).translate(0, 3.5, 0), new THREE.BoxGeometry(1.8, .07, .07).translate(.9, 7, 0)]), lm = new THREE.InstancedMesh(lg, U({ color: 0x9aa0a4, metalness: .6, roughness: .4 }), lp.length), hm = new THREE.InstancedMesh(new THREE.BoxGeometry(.6, .1, .26).translate(1.7, 6.94, 0), new THREE.MeshBasicMaterial({ color: 0x999999 }), lp.length); lp.forEach((p, i) => { M.compose(V.set(p[0], p[1], p[2]), Q.setFromAxisAngle(up, p[3]), V2.set(1, 1, 1)); lm.setMatrixAt(i, M); hm.setMatrixAt(i, M); }); lm.computeBoundingSphere(); hm.computeBoundingSphere(); grp.add(lm, hm);
  // real lanterns: about 5,000 lm of warm LED each, inverse-square, nothing above the horizontal. Only the
  // closest few are live; the rest are too far away to add anything you could see.
  const heads = lp.map(p => [p[0] + Math.cos(p[3]) * 1.7, p[1] + 6.86, p[2] - Math.sin(p[3]) * 1.7]), pts = Array.from({ length: q.posts }, () => { const l = new THREE.PointLight(0xffc68a, 0, 0, 2); grp.add(l); return l; });
  return { group: grp, clear, fin, update(t, night, x, z) { wm.emissiveIntensity = night * .9; hm.material.color.setRGB(.55 + night * 3.2, .55 + night * 2.2, .55 + night * 1.1); const on = smooth(.3, .6, night) * 48, near = on > 0 ? heads.map(h => [Math.hypot(h[0] - x, h[2] - z), h]).sort((a, b) => a[0] - b[0]) : [], edge = near[pts.length]?.[0] ?? 1e9; pts.forEach((l, i) => { const n = near[i]; if (!n || n[0] > 260) { l.intensity = 0; return; } l.position.set(...n[1]); l.intensity = on * smooth(edge, edge - 14, n[0]); }); const b = Math.sin(t * 3) > .2; for (const l of lamps) l.blink.visible = b; } };
}
