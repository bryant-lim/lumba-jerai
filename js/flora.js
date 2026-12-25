// Jungle: full 3D trees close by, baked billboards further out, ferns and shrubs on the verge.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, lerp, smooth, noise, rng, canvas } from './util.js';
import { G } from './atmos.js';

function leafTexture(w, h, draw) { // keeps leaf colour under transparent texels, so mip-maps have no dark fringe
  const c = canvas(w, h, draw), d = c.getContext('2d').getImageData(0, 0, w, h).data; let R = 0, Gg = 0, B = 0, n = 0;
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200) { R += d[i]; Gg += d[i + 1]; B += d[i + 2]; n++; } R /= n; Gg /= n; B /= n;
  const o = new Uint8Array(d.length); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4, j = ((h - 1 - y) * w + x) * 4, a = d[i + 3] / 255; o[j] = lerp(R, d[i], a); o[j + 1] = lerp(Gg, d[i + 1], a); o[j + 2] = lerp(B, d[i + 2], a); o[j + 3] = d[i + 3]; }
  const t = new THREE.DataTexture(o, w, h); t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true; return t;
}
const leaf = (c, x, y, a, l, w, col) => { c.save(); c.translate(x, y); c.rotate(a); c.fillStyle = col; c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(l * .45, -w, l, 0); c.quadraticCurveTo(l * .45, w, 0, 0); c.fill(); c.strokeStyle = 'rgba(210,230,150,.22)'; c.lineWidth = 1; c.beginPath(); c.moveTo(0, 0); c.lineTo(l, 0); c.stroke(); c.restore(); };
function clusterAtlas() { // 2x2: broadleaf, fine leaf, fern frond, blade/palm frond
  const r = rng(9), g = (h, s, l) => `hsl(${h + r() * 22 - 11},${s + r() * 14}%,${l + r() * 13}%)`;
  return leafTexture(1024, 1024, c => {
    for (let k = 0; k < 230; k++) { const a = r() * 6.28, d = Math.sqrt(r()) * 200, x = 256 + Math.cos(a) * d, y = 256 + Math.sin(a) * d; leaf(c, x, y, a + r() * 1.6 - .8, 38 + r() * 34, 9 + r() * 8, g(91, 27, 25 + 15 * k / 230)); }
    for (let k = 0; k < 620; k++) { const a = r() * 6.28, d = Math.sqrt(r()) * 212 * (.72 + .28 * Math.sin(a * 5)), x = 768 + Math.cos(a) * d, y = 256 + Math.sin(a) * d; leaf(c, x, y, a + r() * 2 - 1, 19 + r() * 17, 5 + r() * 4, g(84, 26, 27 + 15 * k / 620)); }
    for (let f = 0; f < 9; f++) { const a = -Math.PI / 2 + (f - 4) * .3 + r() * .1; let x = 256, y = 1010, L = 400 + r() * 70, b = a; for (let i = 0; i < 44; i++) { b += (f - 4) * .008; x += Math.cos(b) * L / 44; y += Math.sin(b) * L / 44; const l = 58 * Math.sin(Math.PI * (i + 5) / 50); leaf(c, x, y, b + 1.15, l, 5, g(88, 30, 30)); leaf(c, x, y, b - 1.15, l, 5, g(88, 30, 33)); } }
    for (let k = 0; k < 95; k++) { const x = 768 + (r() - .5) * 210, a = -Math.PI / 2 + (x - 768) * .0042 + (r() - .5) * .5; leaf(c, x, 1016, a, 190 + r() * 270, 5 + r() * 6, g(76, 29, 31)); }
  });
}
const UVQ = [[0, .5], [.5, .5], [0, 0], [.5, 0]];
function quad(cx, cy, cz, s, sy, e, q, C, ao, flip) { // leaf card with outward-facing normals
  const g = new THREE.PlaneGeometry(s, sy), u = g.attributes.uv, [a, b] = UVQ[q]; for (let i = 0; i < 4; i++) u.setXY(i, a + .004 + (flip ? 1 - u.getX(i) : u.getX(i)) * .492, b + .004 + u.getY(i) * .492);
  g.rotateX(e[0]); g.rotateY(e[1]); g.rotateZ(e[2]); g.translate(cx, cy, cz); const p = g.attributes.position, n = g.attributes.normal, col = new Float32Array(12), v = new THREE.Vector3();
  for (let i = 0; i < 4; i++) { v.set(p.getX(i) - C[0], (p.getY(i) - C[1]) * .9 + .6, p.getZ(i) - C[2]).normalize(); n.setXYZ(i, v.x, v.y, v.z); const s2 = ao * (.72 + .28 * smooth(-1, 1, v.y)); col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = s2; } g.setAttribute('color', new THREE.BufferAttribute(col, 3)); return g;
}
const limb = (a, b, r0, r1, s = 6) => { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), L = A.distanceTo(B), g = new THREE.CylinderGeometry(r1, r0, L, s, 1, true); g.translate(0, L / 2, 0); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.sub(A).normalize())); g.translate(...a); return g; };
function crown(r, blobs, n, size, q) { const out = []; let H = 0; blobs.forEach(b => H = Math.max(H, b[1] + b[3])); for (const [x, y, z, R] of blobs) for (let i = 0; i < n; i++) { const a = r() * 6.28, u = r() * 1.7 - .7, k = Math.sqrt(1 - Math.min(1, u * u)), d = R * (.55 + .45 * r()), s = size * (.75 + r() * .5); out.push(quad(x + Math.cos(a) * k * d, y + u * d * .72, z + Math.sin(a) * k * d, s, s, [r() * 1.6 - .8, r() * 6.28, r() * 1.2 - .6], q, [x * .4, y * .85, z * .4], lerp(.5, 1, smooth(-.7, .8, u) * .6 + .4 * (d / R)), r() < .5)); } return out; }
function species() {
  const r = rng(41), L = [];
  const mk = (n, w, h, limbs, cards) => L.push({ n, w, h, wood: mergeGeometries(limbs), leaves: mergeGeometries(cards) });
  { const b = [[0, 19, 0, 4.4], [3.6, 17, 1, 3], [-3.4, 17.4, -.8, 3], [.6, 16.4, -3.6, 2.9], [-.8, 16.7, 3.4, 2.8]]; mk('tall', 15, 24, [limb([0, -1, 0], [.2, 10, 0], .48, .32, 8), limb([.2, 10, 0], [0, 18, 0], .32, .14), ...b.slice(1).map(p => limb([.15, 12.5, 0], p.slice(0, 3), .16, .05, 5))], [...crown(r, b, 13, 4.4, 0), ...[0, 1, 2].map(i => quad(Math.cos(i * 2) * .7, 6 + i * 2.6, Math.sin(i * 2) * .7, 2.4, 3.2, [0, i * 2, 0], 0, [0, 6, 0], .6))]); }
  { const b = [[0, 9.6, 0, 3.6], [2.6, 7.6, 1, 2.6], [-2.6, 8, -.6, 2.7], [0, 7.2, -2.7, 2.4], [.4, 7.4, 2.7, 2.4]]; mk('broad', 12, 14, [limb([0, -1, 0], [-.3, 5, .1], .3, .2, 7), limb([-.3, 5, .1], [0, 9, 0], .2, .07), ...b.slice(1).map(p => limb([-.25, 4.6, .1], p.slice(0, 3), .12, .04, 5))], crown(r, b, 13, 3.6, 0)); }
  { const b = [[.2, 6.6, 0, 1.9], [.9, 5, .4, 1.5], [-.9, 5.5, -.2, 1.5], [0, 3.6, .3, 1.2]]; mk('slim', 6.2, 9.4, [limb([0, -1, 0], [.2, 6.6, 0], .11, .04, 6), limb([.1, 3, 0], [.9, 5, .4], .05, .02, 4), limb([.1, 3.4, 0], [-.9, 5.5, -.2], .05, .02, 4)], crown(r, b, 13, 2.2, 1)); }
  { const c = [], T = [0, 8.6, 0]; for (let i = 0; i < 15; i++) { const a = i * 2.4, u = .5 - i * .075, k = Math.cos(u); c.push(quad(Math.cos(a) * k * 1.9, T[1] + Math.sin(u) * 1.9, Math.sin(a) * k * 1.9, 2.1, 4.2, [0, 0, 0], 2, [0, 7.6, 0], .95)); const g = c[i]; g.translate(-Math.cos(a) * k * 1.9, -T[1] - Math.sin(u) * 1.9, -Math.sin(a) * k * 1.9); g.rotateZ(-Math.PI / 2 + u); g.rotateY(-a); g.translate(Math.cos(a) * k * 1.9, T[1] + Math.sin(u) * 1.9, Math.sin(a) * k * 1.9); } mk('palm', 8.4, 12, [limb([0, -1, 0], [.35, 4, 0], .19, .14, 7), limb([.35, 4, 0], [0, 8.7, 0], .14, .1, 7)], c); }
  { const b = [[0, 3.9, 0, 1.9], [1.4, 3.2, .5, 1.5], [-1.4, 3.3, -.3, 1.5], [.1, 3, -1.4, 1.3]]; mk('montane', 6.4, 6.4, [limb([0, -1, 0], [.35, 1.6, .1], .15, .11, 6), limb([.35, 1.6, .1], [0, 4, 0], .11, .04, 5), ...b.slice(1).map(p => limb([.3, 1.6, .1], p.slice(0, 3), .07, .02, 4))], crown(r, b, 12, 2.1, 1)); }
  const small = []; const cross = (n, w, h, q, tilt, ao) => { const o = []; for (let i = 0; i < n; i++) o.push(quad(0, h * .46, 0, w, h, [tilt * (i % 2 ? 1 : -1), i * Math.PI / n + .2, 0], q, [0, -.5, 0], ao)); return mergeGeometries(o); };
  small.push(cross(3, 1.7, 1.25, 2, .25, 1), cross(3, 1.3, 1.0, 3, .12, 1), mergeGeometries(crown(r, [[0, .55, 0, .75], [.5, .4, .2, .5]], 7, 1.15, 0)));
  return { L, small };
}
function foliageMat(map, wind) {
  const m = new THREE.MeshLambertMaterial({ map, vertexColors: true, side: THREE.DoubleSide, alphaTest: .38 });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, { uTime: G.uTime, uWind: G.uWind, uSunI: G.uSunI, uWet: G.uWet, uCut: G.uCut });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime,uWind;').replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
      { vec3 ip=instanceMatrix[3].xyz; float w=min(uWind,14.)*${wind.toFixed(3)}; float ph=ip.x*.35+ip.z*.27+position.y*.5; transformed.x+=(sin(uTime*1.5+ph)+.5*sin(uTime*3.7+ph*2.3+position.z*2.))*w*position.y*.05; transformed.z+=cos(uTime*1.2+ph*1.3+position.x)*w*position.y*.035; }
      #endif`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uSunI,uWet; uniform vec4 uCut;').replace('#include <map_fragment>', '\n#ifdef USE_FOG\n{ float cl_=length(vFogW), ct_=dot(vFogW,uCut.xyz); float cr_=length(vFogW-uCut.xyz*ct_); float k_=min(smoothstep(.6,2.6,cl_), uCut.w>0.&&ct_>0.&&ct_<uCut.w ? smoothstep(1.2,3.4,cr_) : 1.); if(fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))>k_) discard; }\n#endif\n#include <map_fragment>').replace('#include <normal_fragment_begin>', 'float faceDirection=1.; vec3 normal=normalize(vNormal); vec3 nonPerturbedNormal=normal;')
      .replace('#include <opaque_fragment>', `
      #ifdef USE_FOG
      { float tl=pow(max(dot(normalize(vFogW),sunD),0.),3.); outgoingLight+=diffuseColor.rgb*vec3(1.25,1.3,.62)*tl*uSunI*.5; } 
      #endif
      outgoingLight*=mix(1.,.8,uWet);
      #include <opaque_fragment>`);
  }; return m;
}
export class Flora {
  constructor(road, ter, scene, renderer, q, clear) {
    Object.assign(this, { road, ter, q, clear }); this.group = new THREE.Group(); scene.add(this.group); const atlas = clusterAtlas(), sp = species(); this.sp = sp.L; this.tiles = new Map(); this.T = 32; this.last = new THREE.Vector3(1e9, 0, 0);
    const lm = foliageMat(atlas, .07), sm = foliageMat(atlas, .28), wood = new THREE.MeshLambertMaterial({ color: 0x857a68 }), maxN = q.nearTrees;
    wood.onBeforeCompile = s => { s.uniforms.uNoise = G.uNoise; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vL;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvL=position;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vL; uniform sampler2D uNoise;').replace('#include <map_fragment>', 'vec4 bn=texture2D(uNoise,vec2(atan(vL.x,vL.z)*.6,vL.y*.13)); diffuseColor.rgb*=mix(.45,1.5,bn.r); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.10,.13,.05),smoothstep(.5,.75,bn.g)*.7);'); };
    const inst = (g, m, n, sh) => { const i = new THREE.InstancedMesh(g, m, n); i.count = 0; i.frustumCulled = false; i.castShadow = sh; i.receiveShadow = true; i.instanceMatrix.setUsage(THREE.DynamicDrawUsage); i.setColorAt(0, new THREE.Color(1, 1, 1)); this.group.add(i); return i; };
    this.near = this.sp.map(s => [inst(s.leaves, lm, maxN, true), inst(s.wood, wood, maxN, true)]);
    this.bake(renderer, atlas, wood); this.far = this.sp.map((s, i) => { const g = new THREE.PlaneGeometry(s.w, s.h).translate(0, s.h / 2 - .6, 0), u = g.attributes.uv; for (let k = 0; k < 4; k++) u.setXY(k, (i + .01 + u.getX(k) * .98) / 5, u.getY(k)); const m = inst(g, this.bbMat, q.farTrees, false); m.receiveShadow = false; return m; });
    this.small = sp.small.map((g, i) => { const m = inst(g, sm, q.shrubs, false); return m; });
  }
  bake(ren, atlas, wood) {
    const N = this.sp.length, W = 256, H = 512, rt = new THREE.WebGLRenderTarget(W * N, H, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, type: THREE.HalfFloatType }), sc = new THREE.Scene(), old = ren.getClearColor(new THREE.Color()), oa = ren.getClearAlpha(), ac = ren.autoClear;
    const lm = new THREE.MeshBasicMaterial({ map: atlas, vertexColors: true, alphaTest: .4, side: THREE.DoubleSide }), wm = new THREE.MeshBasicMaterial({ color: 0x6e6454 });
    ren.setRenderTarget(rt); ren.setClearColor(0x22300f, 0); ren.clear(); ren.autoClear = false;
    this.sp.forEach((s, i) => { const a = new THREE.Mesh(s.leaves, lm), b = new THREE.Mesh(s.wood, wm); sc.add(a, b); const c = new THREE.OrthographicCamera(-s.w / 2, s.w / 2, s.h - .6, -.6, -40, 40); c.updateMatrixWorld(); rt.viewport.set(i * W, 0, W, H); ren.setRenderTarget(rt); ren.render(sc, c); sc.remove(a, b); });
    ren.setRenderTarget(null); ren.autoClear = ac; ren.setClearColor(old, oa); this.rt = rt;
    const m = this.bbMat = new THREE.MeshLambertMaterial({ map: rt.texture, alphaTest: .33, side: THREE.DoubleSide });
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, { uSunI: G.uSunI, uCut: G.uCut });
      s.vertexShader = s.vertexShader.replace('#include <defaultnormal_vertex>', 'vec3 ic_=instanceMatrix[3].xyz; vec3 tc_=cameraPosition-ic_; float tl_=max(length(tc_.xz),.01); vec3 transformedNormal=(viewMatrix*vec4(normalize(vec3(tc_.x/tl_*.45,.75,tc_.z/tl_*.45)),0.)).xyz;')
        .replace('#include <project_vertex>', 'vec3 wp_=ic_+vec3(tc_.z,0.,-tc_.x)/tl_*position.x*length(instanceMatrix[0].xyz)+vec3(0.,position.y*length(instanceMatrix[1].xyz),0.); vec4 mvPosition=viewMatrix*vec4(wp_,1.); gl_Position=projectionMatrix*mvPosition;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uSunI; uniform vec4 uCut;').replace('#include <map_fragment>', '\n#ifdef USE_FOG\n{ float cl_=length(vFogW), ct_=dot(vFogW,uCut.xyz); float cr_=length(vFogW-uCut.xyz*ct_); float k_=min(smoothstep(.6,2.6,cl_), uCut.w>0.&&ct_>0.&&ct_<uCut.w ? smoothstep(1.2,3.4,cr_) : 1.); if(fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))>k_) discard; }\n#endif\n#include <map_fragment>').replace('#include <normal_fragment_begin>', 'float faceDirection=1.; vec3 normal=normalize(vNormal); vec3 nonPerturbedNormal=normal;')
        .replace('#include <opaque_fragment>', '\n#ifdef USE_FOG\n{ float tl=pow(max(dot(normalize(vFogW),sunD),0.),3.); outgoingLight+=diffuseColor.rgb*vec3(1.25,1.3,.62)*tl*uSunI*.4; }\n#endif\n#include <opaque_fragment>');
    };
  }
  gen(i, j) {
    const T = this.T, x0 = i * T, z0 = j * T, r = rng((i * 92821) ^ (j * 68917) ^ 1234), tr = [], sh = [], o = {}, cl = this.clear.filter(c => c[0] > x0 - c[2] - 6 && c[0] < x0 + T + c[2] + 6 && c[1] > z0 - c[2] - 6 && c[1] < z0 + T + c[2] + 6), hit = (x, z, m) => cl.some(c => Math.hypot(c[0] - x, c[1] - z) < c[2] + m);
    const mid = this.road.legs(x0 + T / 2, z0 + T / 2, 60), nearRoad = !!mid, st = nearRoad ? 4.6 : 6.4;
    for (let a = 0; a < T; a += st) for (let b = 0; b < T; b += st) {
      const x = x0 + a + r() * st, z = z0 + b + r() * st, k = r(), y = this.ter.H(x, z, 0, o); if (o.e < 1.9 || y < 1.2) { continue; }
      const low = y < 26 + noise(x * .02, z * .02) * 12; if (low && k > (o.e < 60 ? .16 : .05)) continue; if (hit(x, z, 1.5)) continue;
      if (!low && o.e < 46 && o.side && o.s > 1200) { const si = clamp(Math.round(o.s / 3), 0, this.road.n - 1), dn = this.road.drop[o.side < 0 ? 0 : 1][si]; if (dn < -2.5 && noise(o.s * .011, 7) > .63) { if (k > .12) continue; } }
      let sp, sc = .72 + r() * .55; const q = r();
      if (low) { sp = q < .5 ? 3 : q < .8 ? 2 : 1; sc *= .85; } else if (y > 1060) { sp = q < .8 ? 4 : 2; sc *= .8; } else if (y > 780) { sp = q < .45 ? 4 : q < .8 ? 2 : 1; sc *= .86; } else sp = o.e < 6 ? (q < .55 ? 2 : q < .8 ? 1 : q < .88 ? 3 : 0) : q < .34 ? 0 : q < .74 ? 1 : q < .93 ? 2 : 3;
      if ((sp === 0 || sp === 1) && o.e < 3.4) sp = 2; tr.push(sp, x, y - .15, z, sc, r() * 6.28, r());
    }
    if (nearRoad) { const s2 = this.q.shrubStep; for (let a = 0; a < T; a += s2) for (let b = 0; b < T; b += s2) { const x = x0 + a + r() * s2, z = z0 + b + r() * s2, y = this.ter.H(x, z, 0, o); if (o.e < .75 || o.e > 13) continue; const low = y < 30; if (r() > (low ? .35 : lerp(.95, .4, o.e / 13)) || hit(x, z, .2)) continue; const q = r(), sp = low ? (q < .8 ? 1 : 2) : q < .42 ? 0 : q < .62 ? 1 : 2, s = (.55 + r() * .85) * (o.e < 1.6 ? .62 : 1); sh.push(sp, x, y - .08, z, s, r() * 6.28, r()); } }
    return { tr: Float32Array.from(tr), sh: Float32Array.from(sh), used: 0 };
  }
  update(cam, budget = 3, force) {
    const T = this.T, R = this.q.treeR, ci = Math.floor(cam.x / T), cj = Math.floor(cam.z / T), n = Math.ceil(R / T); this.fr = (this.fr || 0) + 1; const t0 = performance.now(); let fresh = false, missing = 0;
    if (!this.order || this.oi !== ci || this.oj !== cj) { this.oi = ci; this.oj = cj; this.order = []; for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) { const d = Math.hypot(i, j); if (d <= n) this.order.push([d, ci + i, cj + j]); } this.order.sort((a, b) => a[0] - b[0]); this.pend = true; }
    if (this.pend) { for (const [, i, j] of this.order) { const k = i + ',' + j; if (!this.tiles.has(k)) { if (performance.now() - t0 > budget) { missing++; continue; } this.tiles.set(k, this.gen(i, j)); fresh = true; } } this.pend = missing > 0; }
    const moved = Math.hypot(cam.x - this.last.x, cam.y - this.last.y, cam.z - this.last.z); this.dirty = this.dirty || fresh; if (!force && moved < 9 && !(this.dirty && this.fr % 12 === 0)) return missing;
    this.last.copy(cam); this.dirty = false; const near = this.near, far = this.far, small = this.small, cn = near.map(() => 0), cf = far.map(() => 0), cs = small.map(() => 0), NR = this.q.nearR, SR = this.q.shrubR;
    const put = (m, i, d, k) => { const A = m.instanceMatrix.array, o = i * 16, s = d[k + 4], c = Math.cos(d[k + 5]) * s, n2 = Math.sin(d[k + 5]) * s; A[o] = c; A[o + 1] = 0; A[o + 2] = -n2; A[o + 3] = 0; A[o + 4] = 0; A[o + 5] = s * (.9 + d[k + 6] * .22); A[o + 6] = 0; A[o + 7] = 0; A[o + 8] = n2; A[o + 9] = 0; A[o + 10] = c; A[o + 11] = 0; A[o + 12] = d[k + 1]; A[o + 13] = d[k + 2]; A[o + 14] = d[k + 3]; A[o + 15] = 1; const C = m.instanceColor.array, t = d[k + 6], j = i * 3; C[j] = .72 + t * .62; C[j + 1] = .82 + ((t * 7) % 1) * .36; C[j + 2] = .62 + ((t * 13) % 1) * .4; };
    for (const [dd, i, j] of this.order) { const t = this.tiles.get(i + ',' + j); if (!t) continue; t.used = this.fr; const a = t.tr; for (let k = 0; k < a.length; k += 7) { const d = Math.hypot(a[k + 1] - cam.x, a[k + 3] - cam.z), s = a[k]; if (d < NR && cn[s] < this.q.nearTrees) { put(near[s][0], cn[s], a, k); put(near[s][1], cn[s], a, k); cn[s]++; } else if (d < R && cf[s] < this.q.farTrees) put(far[s], cf[s]++, a, k); }
      if (dd * T < SR + T) { const b = t.sh; for (let k = 0; k < b.length; k += 7) { const d = Math.hypot(b[k + 1] - cam.x, b[k + 3] - cam.z), s = b[k]; if (d < SR && cs[s] < this.q.shrubs) put(small[s], cs[s]++, b, k); } } }
    const fin = (m, c) => { m.count = c; for (const b of [m.instanceMatrix, m.instanceColor]) { b.clearUpdateRanges(); b.addUpdateRange(0, c * b.itemSize); b.needsUpdate = true; } };
    near.forEach((p, i) => { fin(p[0], cn[i]); fin(p[1], cn[i]); }); far.forEach((m, i) => fin(m, cf[i])); small.forEach((m, i) => fin(m, cs[i]));
    if (this.tiles.size > 1800) for (const [k, t] of this.tiles) if (t.used < this.fr - 400) this.tiles.delete(k);
    return missing;
  }
}
