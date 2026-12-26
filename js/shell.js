// Outer body of the Bezza. Based on "Bezza Perodua Sedan" by sofeaaas27 (CC BY 4.0), see CREDIT.
// The original is one fused, uncoloured solid. Its wheels were cut out, the surface faired and simplified,
// and this file decides per pixel what is paint, glass, lamp, chrome or trim, from outlines traced over
// straight-on side, front and rear views.
import * as THREE from 'three';
import { clamp, canvas } from './util.js';
import { G } from './atmos.js';
export const CREDIT = { title: 'Bezza Perodua Sedan', by: 'sofeaaas27', url: 'https://sketchfab.com/3d-models/bezza-perodua-sedan-fa38fcdd8b9f488588e96d4347bb99ac', licence: 'https://creativecommons.org/licenses/by/4.0/' };
const bytes = s => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u.buffer; };
export function shellGeometry(d) {
  const g = new THREE.BufferGeometry(), q = new Int16Array(bytes(d.pos)), n = new Int8Array(bytes(d.nrm)), p = new Float32Array(q.length), m = new Float32Array(n.length); for (let i = 0; i < q.length; i++) { p[i] = q[i] * d.scale; m[i] = n[i] / 127; }
  const ix = d.verts < 65536 ? new Uint16Array(bytes(d.idx)) : new Uint32Array(bytes(d.idx)); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(m, 3)); g.setIndex(new THREE.BufferAttribute(ix, 1)); g.computeBoundingSphere(); return g;
}
// ---- outlines -------------------------------------------------------------
// Coordinates are pixels of the 450 px/m reference views. Side: x runs front to back. Front and rear: right half only, mirrored.
const K = 476.28, W = 2048, H = 1536, Y = py => (1.6 - (.76 + (360 - py) / 450)) * K;
const WZ = [[-2.075, -2.075], [-1.12, -1.155], [1.202, 1.3], [2.075, 2.075]], warp = z => { for (let i = 1; i < 4; i++) if (z <= WZ[i][0] || i === 3) { const [a, b] = WZ[i - 1], [c, d] = WZ[i]; return b + (z - a) / (c - a) * (d - b); } };
const VIEW = { s: ([x, y]) => [(2.15 - warp((967 - x) / 450)) * K, Y(y) + 3], f: ([x, y]) => [4 + (x - 450) / 450 * K, 768 + Y(y)], b: ([x, y]) => [516 + (x - 450) / 450 * K, 768 + Y(y)] };
const win1 = [[684, 194], [740, 153], [820, 114], [900, 91], [980, 78], [1048, 72], [1017, 238], [700, 262], [640, 262]], win2 = [[1099, 71], [1200, 73], [1290, 79], [1318, 85], [1315, 217], [1087, 233]], win3 = [[1337, 91], [1400, 128], [1445, 167], [1446, 208], [1333, 215]];
const screenF = [[440, 78], [672, 82], [694, 128], [726, 206], [722, 222], [440, 222]], screenR = [[440, 72], [674, 74], [694, 122], [713, 190], [440, 190]];
const hlF = [[601, 353], [660, 336], [755, 316], [772, 330], [772, 383], [634, 388]], hlS = [[108, 387], [118, 362], [160, 336], [240, 319], [316, 316], [300, 342], [262, 368], [180, 386]], tlB = [[720, 214], [757, 224], [790, 246], [790, 326], [666, 344], [690, 300], [712, 246]], tlS = [[1692, 246], [1727, 228], [1800, 221], [1840, 226], [1856, 262], [1850, 346], [1790, 326], [1745, 300]];
// channel: [view, polygon | stroke, width?]
const A = { r: [['s', win1], ['s', win2], ['s', win3], ['f', screenF], ['b', screenR]],
  g: [['s', win1, 15], ['s', win2, 13], ['s', win3, 13], ['s', [[1046, 66], [1102, 66], [1090, 240], [1014, 243]]], ['s', [[604, 262], [640, 226], [690, 196], [700, 266], [606, 274]]], ['s', [[606, 271], [1000, 246], [1462, 213]], 7, 1],
    ['s', [[595, 206], [606, 285], [599, 350], [603, 480], [612, 558], [1040, 560], [1270, 556], [1320, 500], [1400, 400], [1445, 320], [1466, 225], [1473, 168]], 2.6, 1], ['s', [[1048, 245], [1042, 330], [1036, 470], [1040, 558]], 2.6, 1], ['s', [[604, 263], [535, 284], [316, 298]], 2.4, 1], ['s', [[1756, 322], [1742, 365], [1690, 405], [1625, 432], [1566, 443]], 2.4, 1], ['s', [[262, 370], [332, 420]], 2.4, 1], ['s', hlS, 4], ['s', tlS, 4],
    ['s', [[98, 463], [180, 424], [190, 426], [205, 541], [186, 541], [163, 466]]], ['s', [[1838, 517], [1848, 408], [1884, 398], [1884, 517]]], ['s', [[1614, 548], [1890, 527], [1890, 580], [1614, 580]]], ['s', [[30, 566], [300, 588], [300, 640], [30, 640]]],
    ['f', screenF, 16], ['f', [[440, 221], [726, 221], [731, 250], [440, 252]]], ['f', [[440, 353], [601, 354], [634, 388], [598, 414], [440, 414]]], ['f', hlF, 4], ['f', [[440, 430], [578, 430], [580, 472], [628, 472], [716, 588], [690, 588], [660, 572], [440, 572]]], ['f', [[664, 459], [766, 420], [779, 440], [780, 532], [770, 544], [740, 542], [716, 500], [708, 463]]], ['f', [[440, 588], [800, 588], [800, 640], [440, 640]]],
    ['b', screenR, 14], ['b', [[440, 254], [703, 254], [698, 264], [440, 264]]], ['b', [[718, 206], [666, 343], [640, 392], [612, 406], [440, 407]], 2.6, 1], ['b', tlB, 4], ['b', [[440, 276], [579, 276], [579, 342], [440, 342]]], ['b', [[650, 402], [766, 400], [780, 414], [778, 514], [738, 508], [700, 424], [656, 412]]], ['b', [[440, 477], [622, 479], [712, 551], [800, 548], [800, 640], [440, 640]]], ['b', [[786, 200], [856, 200], [872, 222], [858, 256], [794, 258]]]],
  b: [['f', [[440, 380], [630, 383]], 5, 1], ['f', [450, 386, 36, 24]], ['b', [[440, 239], [702, 239], [700, 252], [440, 252]]], ['b', [450, 243, 32, 25]], ['b', [[793, 208], [850, 206], [863, 222], [850, 248], [800, 251]]]] };
const B = { r: [['b', tlB], ['s', tlS], ['b', [[728, 470], [766, 470], [768, 503], [742, 498]]]], g: [['f', hlF], ['s', hlS], ['f', [742, 474, 21, 21]]], b: [['f', [[738, 325], [764, 320], [768, 342], [744, 345]]], ['s', [[232, 324], [300, 320], [286, 340], [226, 344]]]] };
const Cc = { r: [['f', [674, 359, 14, 14]], ['f', [716, 353, 14, 14]]], g: [['f', [[638, 383], [768, 378]], 6, 1], ['s', [[112, 380], [180, 379], [258, 363]], 6, 1], ['f', [742, 474, 10, 10]]], b: [['b', [[722, 284], [782, 281], [783, 318], [680, 335]], 8, 1], ['s', [[1850, 262], [1846, 336], [1790, 317], [1752, 294]], 8, 1]] };
const D = { r: [['b', [[728, 291], [772, 288], [773, 311], [730, 318]]], ['s', [[1786, 268], [1838, 268], [1838, 318], [1795, 306]]]], g: [['b', [[694, 303], [720, 296], [720, 320], [684, 327]]]], b: [['b', [[724, 232], [752, 236], [770, 256], [772, 272], [720, 274]]], ['s', [[1730, 238], [1800, 232], [1826, 236], [1830, 254], [1722, 252]]], ['f', [[738, 325], [764, 320], [768, 342], [744, 345]]]] };
let masks; function maskTex() {
  return masks ||= [A, B, Cc, D].map(M => { const c = canvas(W, H, x => { x.fillStyle = '#000'; x.fillRect(0, 0, W, H); x.globalCompositeOperation = 'lighter'; x.lineJoin = x.lineCap = 'round'; for (const [ch, col] of [['r', '#f00'], ['g', '#0f0'], ['b', '#00f']]) for (const [v, P, w, open] of M[ch]) { x.save(); x.beginPath(); if (v === 's') x.rect(0, 0, W, 766); else x.rect(v === 'f' ? 0 : 512, 768, 508, 768); x.clip(); x.beginPath(); if (typeof P[0] === 'number') { const p = VIEW[v](P); x.ellipse(p[0], p[1], P[2] * K / 450, P[3] * K / 450, 0, 0, 7); } else { P.forEach((q, i) => x[i ? 'lineTo' : 'moveTo'](...VIEW[v](q))); if (!open) x.closePath(); } if (w) { x.strokeStyle = col; x.lineWidth = w; x.stroke(); } else { x.fillStyle = col; x.fill(); } x.restore(); } });
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; t.anisotropy = 8; return t; });
}
const VP = '#include <common>\nvarying vec3 vO, vOn;', VB = '#include <begin_vertex>\nvO=position; vOn=normal;';
const FP = `#include <common>
varying vec3 vO, vOn; uniform sampler2D mA,mB,mC,mD; uniform float lv[8]; uniform vec3 uCab;
vec3 kA,kB,kC,kD; bool kOk;
vec3 kS(sampler2D t, vec2 u, vec2 a, vec2 b){ return textureGrad(t,u,a,b).rgb; }
void kMask(){ vec3 o=vO, n=vOn; float X=abs(o.x); vec2 u,a,b; const vec2 S=vec2(${(K / W).toFixed(6)},${(K / H).toFixed(6)}); float yy=1.-(1.6-o.y)*S.y; bool mir=X>.76&&o.y>.9&&o.z>.3; kOk=true;
  bool nose=abs(o.z)>1.8&&X<.60; if(nose||abs(n.z)>abs(n.x)*.95){ bool f=nose?o.z>0.:n.z>0.; u=vec2((f?4.:516.)/${W}.+X*S.x, yy-.5); a=vec2(sign(o.x)*dFdx(o.x)*S.x,dFdx(o.y)*S.y); b=vec2(sign(o.x)*dFdy(o.x)*S.x,dFdy(o.y)*S.y); kOk=mir?!f:(f?(o.y<.9?o.z>1.3:o.z>0.):(o.y<1.02?o.z<-1.45:o.z<-.8)); }
  else { u=vec2((2.15-o.z)*S.x, yy-3./${H}.); a=vec2(-dFdx(o.z)*S.x,dFdx(o.y)*S.y); b=vec2(-dFdy(o.z)*S.x,dFdy(o.y)*S.y); kOk=!mir&&X>.4; }
  if(kOk){ kA=kS(mA,u,a,b); kB=kS(mB,u,a,b); kC=kS(mC,u,a,b); kD=kS(mD,u,a,b); } else { kA=kB=kC=kD=vec3(0.); }
  if(o.y>.95&&o.z>1.05&&o.z<1.36&&X<.60){ float x2=X*X, gz=o.z-(1.2763-.1832*x2-.3344*x2*x2); kA.g=max(step(gz,-.03)*kA.g,1.-smoothstep(.004,.008,gz)); if(kA.r<=.5&&gz>.008) kA.g=0.; } }`; // the strip between glass and bonnet is black plastic, the bonnet edge is paint
function patch(m, uni, frag, key) {
  m.onBeforeCompile = s => { const t = maskTex(); Object.assign(s.uniforms, { mA: { value: t[0] }, mB: { value: t[1] }, mC: { value: t[2] }, mD: { value: t[3] }, uCab: G.uCab, lv: uni }); s.vertexShader = s.vertexShader.replace('#include <common>', VP).replace('#include <begin_vertex>', VB); s.fragmentShader = s.fragmentShader.replace('#include <common>', FP); for (const [a, b] of frag) s.fragmentShader = s.fragmentShader.replace(`#include <${a}>`, b); };
  m.customProgramCacheKey = () => 'shell' + key; return m;
}
export class Shell {
  constructor(geo, o = {}) { // o.solid: dark opaque windows, for traffic and the lane view
    this.lv = { value: [.25, 1.4, .35, .06, .05, .05, .05, 0] }; const g = this.group = new THREE.Group(), solid = !!o.solid;
    this.paint = patch(new THREE.MeshPhysicalMaterial({ color: 0x8e1019, metalness: .45, roughness: .36, clearcoat: 1, clearcoatRoughness: .04, envMapIntensity: .95, side: solid ? THREE.FrontSide : THREE.DoubleSide }), this.lv, [
      ['map_fragment', `kMask(); ${solid ? '' : 'if(kA.r>.5) discard;'}
        float arch=min(length(vec2(vO.z-1.30,vO.y-.292)),length(vec2(vO.z+1.155,vO.y-.292))); float blk=max(kA.g,max(1.-smoothstep(.343,.349,arch),smoothstep(-.45,-.7,vOn.y)*step(vO.y,.36))); blk=max(blk,step(vO.y,.185)); float rl=smoothstep(.4,.6,kB.r), cl=smoothstep(.4,.6,kB.g), gl=${solid ? 'smoothstep(.4,.6,kA.r)' : '0.'}; float ch=kA.b;
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.011,.012,.013),blk); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.72,.74,.76),ch); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.26,.006,.010),rl); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.24,.25,.27),cl); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.75,.30,.04),kB.b*.8); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.55),kD.g); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.8),kC.r); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.012,.016,.018),gl);
        if(!gl_FrontFacing){ diffuseColor.rgb=vec3(.42,.41,.38); }`],
      ['roughnessmap_fragment', '#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.38,blk); roughnessFactor=mix(roughnessFactor,.14,max(ch,max(rl,max(cl,gl)))); if(!gl_FrontFacing) roughnessFactor=.95;'],
      ['metalnessmap_fragment', '#include <metalnessmap_fragment>\nmetalnessFactor*=1.-max(blk,max(rl,gl)); metalnessFactor=mix(metalnessFactor,1.,ch); metalnessFactor=mix(metalnessFactor,.75,cl); if(!gl_FrontFacing) metalnessFactor=0.;'],
      ['emissivemap_fragment', `#include <emissivemap_fragment>
        totalEmissiveRadiance+=vec3(1.,.93,.80)*kC.r*lv[0]+vec3(1.)*kC.g*lv[1]+vec3(1.,.035,.03)*(kC.b*lv[2]+kD.r*lv[3])+vec3(1.)*kD.g*lv[4]+vec3(1.,.36,.03)*kD.b*(vO.x>0.?lv[5]:lv[6]); if(!gl_FrontFacing) totalEmissiveRadiance=diffuseColor.rgb*uCab;`]
    ], solid ? 'S' : 'P'); const m = new THREE.Mesh(geo, this.paint); m.castShadow = true; m.receiveShadow = true; g.add(m); this.mesh = m;
    if (!solid) { const src = geo.index.array, p = geo.attributes.position.array, ix = []; for (let i = 0; i < src.length; i += 3) if (Math.max(p[src[i] * 3 + 1], p[src[i + 1] * 3 + 1], p[src[i + 2] * 3 + 1]) > .97) ix.push(src[i], src[i + 1], src[i + 2]); const q = new THREE.BufferGeometry(); q.setAttribute('position', geo.attributes.position); q.setAttribute('normal', geo.attributes.normal); q.setIndex(ix); q.boundingSphere = geo.boundingSphere;
      this.glass = patch(new THREE.MeshPhysicalMaterial({ color: 0x0c1416, roughness: .03, transparent: true, opacity: .42, envMapIntensity: 1.5, depthWrite: false }), this.lv, [['map_fragment', 'kMask(); if(kA.r<=.5) discard; if(vO.z>.15&&abs(vO.x)<.62) diffuseColor.a*=.55; float pq_=kA.g; diffuseColor.a=mix(diffuseColor.a,1.,pq_);']], 'G'); const e = new THREE.Mesh(q, this.glass); e.renderOrder = 4; g.add(e); }
  }
  lights({ low, brake, rev, left, right, b }) { const v = this.lv.value; v[0] = low ? 9 : .2; v[1] = low ? 2.4 : 1.7; v[2] = low ? 2.8 : .10; v[3] = brake ? 7 : low ? .5 : .03; v[4] = rev ? 3 : .02; v[5] = left && b ? 2.6 : .02; v[6] = right && b ? 2.6 : .02; }
}
