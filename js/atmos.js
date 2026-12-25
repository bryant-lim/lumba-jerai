// Sun position, sky, haze and a real cloud layer you can drive through.
// Every built-in material's fog is replaced with a height-aware version, so the
// valley haze and the cloud bank look the same on trees, road, car and sky.
import * as THREE from 'three';
import { clamp, lerp, smooth, damp } from './util.js';

export const G = {
  lampW: { value: { x: .38, y: 0 } }, uCab: { value: new THREE.Color() }, uCut: { value: new THREE.Vector4(0, 0, 0, 0) },            // shared by reference with every shader
  atmA: { value: { x: .0001, y: 0, z: 800, w: 1300 } },  // haze k, cloud k, cloud base, cloud top
  sunT: { value: { x: 1, y: .8, z: .6 } },               // in-scatter tint near the sun
  cloudC: { value: { x: .8, y: .82, z: .85 } },
  sunD: { value: { x: 0, y: 1, z: 0 } },
  uTime: { value: 0 }, uWind: { value: 1 }, uWet: { value: 0 }, uNoise: { value: null }, uSunI: { value: 1 }
};
export const ATM = `
uniform vec4 atmA; uniform vec3 sunT; uniform vec3 cloudC; uniform vec3 sunD;
float atmR(float u){ const float W=90.; return u<=0.?0.:(u<W?u*u/(2.*W):u-W*.5); }
vec4 atmFog(vec3 ro, vec3 rd, vec3 fc){
  float dist=length(rd); vec3 d=rd/max(dist,1e-4); float lo=min(ro.y,ro.y+rd.y), hi=max(max(ro.y,ro.y+rd.y),lo+1.);
  float H=900.; float hz=H*(exp(-lo/H)-exp(-hi/H))/(hi-lo);
  float cl=((atmR(hi-atmA.z)-atmR(hi-atmA.w))-(atmR(lo-atmA.z)-atmR(lo-atmA.w)))/(hi-lo);
  float a=dist*atmA.x*hz, b=dist*atmA.y*max(cl,0.); float f=1.-exp(-(a+b));
  float s=max(dot(d,sunD),0.); vec3 c=mix(fc,cloudC,b/(a+b+1e-6)); c+=sunT*(pow(s,8.)*.55+pow(s,64.)*.5);
  return vec4(c,f);
}`;
const C = THREE.ShaderChunk;
C.fog_pars_vertex = `#ifdef USE_FOG
varying vec3 vFogW;
#endif`;
C.fog_vertex = `#ifdef USE_FOG
vFogW = mvPosition.xyz * mat3(viewMatrix);
#endif`;
C.fog_pars_fragment = `#ifdef USE_FOG
uniform vec3 fogColor; varying vec3 vFogW; ${ATM}
#endif`;
C.fog_fragment = `#ifdef USE_FOG
vec4 fg_=atmFog(cameraPosition,vFogW,fogColor); gl_FragColor.rgb=mix(gl_FragColor.rgb,fg_.rgb,fg_.a);
#endif
if(!(gl_FragColor.r+gl_FragColor.g+gl_FragColor.b<1e5)) gl_FragColor.rgb=vec3(0.); gl_FragColor.rgb=min(max(gl_FragColor.rgb,vec3(0.)),vec3(200.));`;
// A bump-mapped surface seen edge-on has zero screen derivatives, and normalising those gives an invalid colour.
// One such pixel is enough for the bloom to turn the whole picture white for a frame, so guard every division here.
C.bumpmap_pars_fragment = C.bumpmap_pars_fragment.replace('vec3 perturbNormalArb(', 'vec3 sfN(vec3 v,vec3 f){ float l=dot(v,v); return l>1e-24?v*inversesqrt(l):f; }\n\tvec3 perturbNormalArb(')
  .replace('normalize( dFdx( surf_pos.xyz ) )', 'sfN(dFdx(surf_pos.xyz),vec3(0.))').replace('normalize( dFdy( surf_pos.xyz ) )', 'sfN(dFdy(surf_pos.xyz),vec3(0.))').replace('return normalize( abs( fDet ) * surf_norm - vGrad );', 'return sfN(abs(fDet)*surf_norm-vGrad,surf_norm);');
C.normal_fragment_begin = C.normal_fragment_begin.replace('vec3 normal = normalize( vNormal );', 'vec3 normal = dot(vNormal,vNormal)>1e-12?normalize(vNormal):vec3(0.,0.,1.);');
for (const k of ['basic', 'lambert', 'phong', 'standard', 'toon', 'matcap', 'points', 'dashed', 'sprite', 'physical'])
  if (THREE.ShaderLib[k]) Object.assign(THREE.ShaderLib[k].uniforms, { atmA: G.atmA, sunT: G.sunT, cloudC: G.cloudC, sunD: G.sunD, lampW: G.lampW });

// ---- Lamps -----------------------------------------------------------
// Every spot light is a pair of headlamps and every point light a street lantern. Intensities are in
// candela x .03 (so 1 lux of lamp light = .03 scene units) and fall off with 1/d^2, dimmed by the haze.
//  - Dipped beam: UN R112 shape for left-hand traffic. Flat cut-off 0.57 deg below the lamp axis,
//    rising 15 deg on the kerb side, hot spot just under the cut-off, very little stray light above it.
//  - Main beam: a narrow round lobe on the axis, on top of the dipped beam.
//  - Asphalt sends grazing light back to the driver far better than a matt surface (measured
//    luminance coefficients of dry roads), and loses that when wet. lampW.x tilts the light to match.
// A headlamp's roll and main-beam level travel in the light's unused 'decay' field.
C.lights_pars_begin = C.lights_pars_begin.replace(/void getPointLightInfo\([\s\S]*?\n\t\}/, `float lampAir( float d ) {
    #ifdef USE_FOG
      float cy=cameraPosition.y; return exp(-d*(atmA.x+atmA.y*smoothstep(atmA.z-40.,atmA.z+60.,cy)*smoothstep(atmA.w+40.,atmA.w-60.,cy)));
    #else
      return 1.;
    #endif
  }
  void getPointLightInfo( const in PointLight pointLight, const in vec3 geometryPosition, out IncidentLight light ) {
    vec3 l=pointLight.position-geometryPosition; float d2=max(dot(l,l),.04), d=sqrt(d2); light.direction=l/d; light.color=vec3(0.);
    if(pointLight.color.r>0.&&d<70.){ float c=dot(light.direction,viewMatrix[1].xyz); light.color=pointLight.color*smoothstep(0.,.2,c)*(1.+.9*(1.-c))/d2*lampAir(d); }
    light.visible=light.color.r>0.;
  }`).replace(/void getSpotLightInfo\([\s\S]*?\n\t\}/, `uniform vec2 lampW;
  float beamAt( vec3 w, vec3 F, vec3 R, vec3 U, float high ) {
    float f=dot(w,F), r=dot(w,R), u=dot(w,U); if(f<.05) return 0.; float h=atan(r,f)*57.3, v=atan(u,length(vec2(f,r)))*57.3;
    float vc=-.57+clamp(-h*.268,0.,1.7), dv=vc-v, k=smoothstep(-.12,.22,dv), e=max(dv,0.);
    float low=k*(.80*exp(-e/1.7-(h+1.5)*(h+1.5)/50.)+.26*exp(-e/4.2-h*h/450.)+.085*exp(-e/12.-h*h/1200.))+.006*exp(-h*h/800.-max(v,0.)/10.);
    float hi=2.3*exp(-h*h/60.-v*v/11.)+.22*exp(-h*h/500.-v*v/50.); return low+hi*high;
  }
  void getSpotLightInfo( const in SpotLight spotLight, const in vec3 geometryPosition, out IncidentLight light ) {
    vec3 l=spotLight.position-geometryPosition; float d2=max(dot(l,l),.05), d=sqrt(d2); light.direction=l/d; light.color=vec3(0.); light.visible=false;
    if(spotLight.color.r>0.&&d<260.&&dot(light.direction,spotLight.direction)>.05){
      float hi=floor(spotLight.decay*.1+.5), a=spotLight.decay-hi*10.; vec3 F=-spotLight.direction, R0=normalize(cross(F,viewMatrix[1].xyz)), U0=cross(R0,F), R=R0*cos(a)-U0*sin(a), U=U0*cos(a)+R0*sin(a);
      float b=beamAt(normalize(R*.55-l),F,R,U,hi)+beamAt(normalize(-R*.55-l),F,R,U,hi);
      light.color=spotLight.color*b/d2*lampAir(d); light.visible=b>0.; }
  }`);
C.lights_fragment_begin = C.lights_fragment_begin.replace('getSpotLightInfo( spotLight, geometryPosition, directLight );', 'getSpotLightInfo( spotLight, geometryPosition, directLight ); { float nl_=dot(directLight.direction,geometryNormal); directLight.direction=normalize(directLight.direction+geometryNormal*lampW.x*smoothstep(0.,.02,nl_)*(1.-nl_)); }');

// ---- Sun -------------------------------------------------------------
// date is a real instant. Returns direction in world axes (x east, y up, z south).
export function sunAt(ms, lat = 5.79, lon = 100.43) {
  const d = ms / 86400000 - 10957.5, r = Math.PI / 180;             // days since J2000
  const g = (357.529 + .98560028 * d) * r, q = 280.459 + .98564736 * d, L = (q + 1.915 * Math.sin(g) + .02 * Math.sin(2 * g)) * r, e = 23.439 * r;
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L)), dec = Math.asin(Math.sin(e) * Math.sin(L));
  const gmst = (18.697374558 + 24.06570982441908 * d) % 24, H = (gmst * 15 + lon) * r - ra, la = lat * r;
  const y = Math.sin(la) * Math.sin(dec) + Math.cos(la) * Math.cos(dec) * Math.cos(H);
  const e1 = -Math.cos(dec) * Math.sin(H), n = Math.cos(la) * Math.sin(dec) - Math.sin(la) * Math.cos(dec) * Math.cos(H);
  return new THREE.Vector3(e1, y, -n).normalize();
}
// ---- Weather ---------------------------------------------------------
// cover, vis (m), cloud k, base, top, rain 0-1, wind m/s, storm
export const WX = {
  clear: { n: 'Clear', cover: .16, vis: 38000, k: 0, base: 1500, top: 1700, rain: 0, wind: 2, storm: 0 },
  partly: { n: 'Partly cloudy', cover: .48, vis: 28000, k: 0, base: 1500, top: 1700, rain: 0, wind: 3, storm: 0 },
  overcast: { n: 'Overcast', cover: .95, vis: 18000, k: .0012, base: 1050, top: 1500, rain: 0, wind: 4, storm: 0 },
  mist: { n: 'Mountain mist', cover: .8, vis: 9000, k: .011, base: 560, top: 1350, rain: 0, wind: 2, storm: 0 },
  seacloud: { n: 'Sea of clouds', cover: .1, vis: 30000, k: .02, base: 330, top: 620, rain: 0, wind: 1.5, storm: 0 },
  drizzle: { n: 'Drizzle', cover: .95, vis: 9000, k: .0045, base: 800, top: 1500, rain: .3, wind: 4, storm: 0 },
  rain: { n: 'Heavy rain', cover: 1, vis: 2600, k: .006, base: 680, top: 1500, rain: .85, wind: 8, storm: 0 },
  storm: { n: 'Thunderstorm', cover: 1, vis: 1900, k: .007, base: 600, top: 1500, rain: 1, wind: 13, storm: 1 }
};
export function fromForecast(r) {   // Open-Meteo hourly row -> weather parameters
  const c = r.wc, wet = r.p > 0 || c >= 51, storm = c >= 95;
  let key = storm ? 'storm' : r.p > 2.5 || c === 65 || c === 82 ? 'rain' : wet ? 'drizzle' : c === 45 || c === 48 ? 'mist' : r.cc > 85 ? 'overcast' : r.cc > 30 ? 'partly' : 'clear';
  const w = { ...WX[key], key }; w.cover = Math.max(w.cover * .4, r.cc / 100); w.wind = (r.ws || 6) / 3.6;
  if (r.vis) w.vis = clamp(r.vis, 1500, 40000);
  if (!wet && r.rh > 92 && r.cc > 60) { w.k = .004; w.base = 780; w.top = 1400; w.n = w.n + ', summit in cloud'; }
  w.rain = wet ? clamp(.18 + r.p / 8, 0, 1) : 0; return w;
}
// ---- Sky dome --------------------------------------------------------
const KEY = [ // elevation deg, zenith, horizon, sun colour, sun intensity, hemi intensity
  [-18, '#04060f', '#0a1020', '#8fa8d8', .20, .17], [-7, '#0f1a38', '#343c5c', '#8fa8d8', .18, .30], [-2, '#25406f', '#c8745a', '#ff6a30', .1, .75],
  [2, '#38598f', '#f0a468', '#ff8a45', 1.5, 1.25], [9, '#3b72b8', '#eed0a8', '#ffc98a', 2.9, 1.85], [25, '#2f6dc0', '#bdd6ea', '#fff0dc', 3.9, 2.5], [90, '#2763bd', '#aacbe8', '#fffaf2', 4.3, 2.8]
].map(k => [k[0], new THREE.Color(k[1]), new THREE.Color(k[2]), new THREE.Color(k[3]), k[4], k[5]]);

// Sun shadows cover a box around the car. Fade them out at its edge, not along a hard line.
THREE.ShaderChunk.shadowmap_pars_fragment = THREE.ShaderChunk.shadowmap_pars_fragment.replaceAll('return mix( 1.0, shadow, shadowIntensity );', 'vec2 fe_=abs(shadowCoord.xy-.5); return mix( 1.0, shadow, shadowIntensity*(1.-smoothstep(.38,.495,max(fe_.x,fe_.y))) );');
export class Atmosphere {
  constructor(scene, renderer, noiseTex, q) {
    this.scene = scene; this.renderer = renderer; this.q = q; G.uNoise.value = noiseTex;
    this.cur = { ...WX.partly }; this.target = { ...WX.partly }; this.wet = 0; this.flash = 0; this.nextFlash = 5;
    this.sun = new THREE.DirectionalLight(0xffffff, 3); this.sun.castShadow = q.shadow > 0;
    const S = this.sun.shadow; S.mapSize.set(q.shadow || 512, q.shadow || 512); this.R = q.shadowR;
    Object.assign(S.camera, { left: -this.R, right: this.R, top: this.R, bottom: -this.R, near: 1, far: 420 }); S.bias = -.0004; S.normalBias = .06; S.radius = 2.2;
    this.hemi = new THREE.HemisphereLight(0xbfd8f0, 0x5a5238, 1.2);
    scene.add(this.sun, this.sun.target, this.hemi); scene.fog = new THREE.FogExp2(0xbcd0e0, .0001);
    this.zen = new THREE.Color(); this.hor = new THREE.Color(); this.sunC = new THREE.Color(); this.dir = new THREE.Vector3(0, 1, 0); this.moonDir = new THREE.Vector3(-.4, .55, .5).normalize();
    this.u = { zen: { value: this.zen }, hor: { value: this.hor }, sunC: { value: this.sunC }, trueSun: { value: this.dir }, moon: { value: this.moonDir }, cover: { value: .4 }, night: { value: 0 }, flash: { value: 0 }, sunVis: { value: 1 }, fogC: { value: scene.fog.color }, uTime: G.uTime, uNoise: G.uNoise, atmA: G.atmA, sunT: G.sunT, cloudC: G.cloudC, sunD: G.sunD, env: { value: 0 } };
    this.mat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, depthTest: true, fog: false, uniforms: this.u,
      vertexShader: `varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.); gl_Position=p.xyww; }`,
      fragmentShader: `varying vec3 vD; uniform vec3 zen,hor,sunC,trueSun,moon,fogC; uniform float cover,night,flash,sunVis,uTime,env; uniform sampler2D uNoise; ${ATM}
      float h13(vec3 p){ p=fract(p*.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); }
      float cl(vec2 p){ return texture2D(uNoise,p).r*.62+texture2D(uNoise,p*2.7+.3).g*.26+texture2D(uNoise,p*7.1).r*.12; }
      void main(){ vec3 d=normalize(vD); float up=max(d.y,0.);
        vec3 c=mix(hor,zen,pow(clamp(up,0.,1.),.42)); float s=max(dot(d,trueSun),0.);
        c+=sunC*(pow(s,6.)*.10+pow(s,40.)*.22+pow(s,400.)*.7)*sunVis;
        float disk=smoothstep(.99985,.99993,dot(d,trueSun)); c+=sunC*disk*24.*sunVis*step(.5,1.-env);
        if(night>.01){ vec3 g=floor(d*170.); float st=h13(g); vec3 f=fract(d*170.)-.5; c+=vec3(.9,.95,1.)*smoothstep(.9965,1.,st)*smoothstep(.32,.0,length(f))*night*(1.-cover)*smoothstep(.02,.25,d.y)*1.6;
          float m=dot(d,moon); c+=vec3(.85,.9,1.)*(smoothstep(.99972,.99982,m)*2.4+pow(max(m,0.),300.)*.14+pow(max(m,0.),12.)*.03)*night*(1.-cover*.85); }
        if(d.y>.015){
          vec2 p=d.xz/(d.y+.10); vec2 w=vec2(uTime*.0009,uTime*.0004);
          float hi=cl(p*vec2(.035,.012)+w*.6+.37); c=mix(c,mix(hor,vec3(1.),.35)*(.55+.6*(1.-night)),smoothstep(.55,.95,hi)*.35*(1.-night*.8));
          float n=cl(p*.085+w); float th=mix(.80,.18,cover); float den=smoothstep(th,th+.24,n);
          vec2 sd=normalize(trueSun.xz+1e-4)*.02; float n2=cl(p*.085+w+sd); float lit=clamp(.62+(n-n2)*5.,0.,1.);
          vec3 dark=mix(cloudC*.62,cloudC*.34,smoothstep(.8,1.,cover)*n); vec3 brt=cloudC*1.12+sunC*.16*sunVis;
          vec3 cc=mix(dark,brt,lit*(1.-.55*smoothstep(.75,1.,cover))); cc+=sunC*pow(s,10.)*.5*(1.-den*.6)*sunVis;
          c=mix(c,cc,den*smoothstep(.015,.14,d.y)*.96); }
        c+=vec3(.6,.68,.9)*flash*(.3+.7*up);
        float dist=d.y>0.?min(60000.,(2600.-min(cameraPosition.y,2500.))/max(d.y,.0001)):60000.;
        vec4 f=atmFog(cameraPosition,d*dist,fogC); c=mix(c,f.rgb,f.a);
        gl_FragColor=vec4(c,1.); }`
    });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), this.mat); this.dome.frustumCulled = false; this.dome.renderOrder = -10; scene.add(this.dome);
    this.pm = new THREE.PMREMGenerator(renderer); this.envScene = new THREE.Scene();
    const m2 = this.mat; this.envDome = new THREE.Mesh(this.dome.geometry, m2); this.envDome.frustumCulled = false; this.envScene.add(this.envDome);
    this.ground = new THREE.Mesh(new THREE.CircleGeometry(60, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x1e2a16, fog: false })); this.ground.position.y = -4; this.envScene.add(this.ground);
    this.trees = new THREE.Mesh(new THREE.CylinderGeometry(50, 50, 22, 40, 1, true).translate(0, 6, 0), new THREE.MeshBasicMaterial({ color: 0x18240f, fog: false, side: THREE.BackSide })); this.envScene.add(this.trees); this.envMats = []; this.envKey = ''; this.buildRain();
  }
  buildRain() {
    const n = this.q.rain, g = new THREE.InstancedBufferGeometry(), off = new Float32Array(n * 3);
    for (let i = 0; i < n * 3; i++) off[i] = Math.random();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('off', new THREE.InstancedBufferAttribute(off, 3)); g.instanceCount = n;
    this.rainU = { uTime: G.uTime, amt: { value: 0 }, vel: { value: new THREE.Vector3() }, col: { value: new THREE.Color(.6, .65, .7) } };
    this.rainMesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: this.rainU, transparent: true, depthWrite: false,
      vertexShader: `attribute vec3 off; uniform float uTime,amt; uniform vec3 vel; varying float vA; varying float vY;
      void main(){ vec3 B=vec3(26.,18.,26.); vec3 v=vec3(1.4,-13.,.6); vec3 p=off*B+v*uTime; p=mod(p-cameraPosition+B*.5,B)-B*.5; vec3 rel=normalize(v-vel);
        vec3 w=cameraPosition+p; vec3 toC=normalize(-p); vec3 side=normalize(cross(rel,toC)); float len=.35+.018*length(v-vel)*1.2;
        w+=side*position.x*.0042+rel*(position.y-.5)*len; vA=smoothstep(13.,5.,length(p))*step(off.x*.999,amt)*smoothstep(.5,1.6,length(p)); vY=position.y; gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }`,
      fragmentShader: `uniform vec3 col; varying float vA,vY; void main(){ gl_FragColor=vec4(col,vA*.34*sin(vY*3.14)); }`
    }));
    this.rainMesh.frustumCulled = false; this.rainMesh.visible = false; this.rainMesh.renderOrder = 20; this.scene.add(this.rainMesh);
  }
  setWeather(w, instant) { this.target = { ...w }; if (instant) { this.cur = { ...w }; this.wet = w.rain > .02 ? clamp(.45 + w.rain) : 0; } }
  update(dt, ms, cam, focus, camVel) {
    const c = this.cur, t = this.target; for (const k of ['cover', 'vis', 'k', 'base', 'top', 'rain', 'wind', 'storm']) c[k] = damp(c[k], t[k], .5, dt);
    this.wet = damp(this.wet, c.rain > .02 ? clamp(.45 + c.rain) : 0, c.rain > .02 ? .15 : .03, dt);
    G.uTime.value += dt; G.uWind.value = c.wind; G.uWet.value = this.wet; G.lampW.value.x = lerp(.38, .07, this.wet);
    this.dir.copy(sunAt(ms)); const el = Math.asin(this.dir.y) * 57.2958; this.elev = el;
    let i = 0; while (i < KEY.length - 2 && el > KEY[i + 1][0]) i++;
    const a = KEY[i], b = KEY[i + 1], f = clamp((el - a[0]) / (b[0] - a[0])), ov = smooth(.55, 1, c.cover) * .92, night = smooth(-3, -12, el); this.night = smooth(3, -5, el); this.nightSky = night;
    this.zen.lerpColors(a[1], b[1], f); this.hor.lerpColors(a[2], b[2], f); this.sunC.lerpColors(a[3], b[3], f);
    const lum = (this.zen.r * .2 + this.zen.g * .7 + this.zen.b * .1) * .5 + (this.hor.r * .2 + this.hor.g * .7 + this.hor.b * .1) * .55, gr = new THREE.Color(lum * .93, lum * .98, lum * 1.05).multiplyScalar(1 - .35 * c.rain);
    this.zen.lerp(gr, ov); this.hor.lerp(gr.clone().multiplyScalar(1.15), ov);
    const sv = 1 - ov * .97; this.u.sunVis.value = sv; this.u.cover.value = c.cover; this.u.night.value = night;
    if (c.storm > .5) { this.nextFlash -= dt; if (this.nextFlash < 0) { this.flash = 1; this.nextFlash = 4 + Math.random() * 14; this.onThunder?.(1 + Math.random() * 3.5); } }
    this.flash = Math.max(0, this.flash - dt * (Math.random() * 6 + 1.5)); this.u.flash.value = this.flash * (Math.random() * .5 + .5);
    const I = lerp(a[4], b[4], f), H = lerp(a[5], b[5], f), fc = this.scene.fog.color;
    fc.copy(this.hor).lerp(this.zen, .12); const br = fc.r * .3 + fc.g * .6 + fc.b * .1; G.cloudC.value.x = lerp(fc.r, br, .6) * 1.22 + this.sunC.r * .1 * sv * (el > 0 ? 1 : 0); G.cloudC.value.y = lerp(fc.g, br, .6) * 1.22 + this.sunC.g * .1 * sv * (el > 0 ? 1 : 0); G.cloudC.value.z = lerp(fc.b, br, .6) * 1.25 + this.sunC.b * .1 * sv * (el > 0 ? 1 : 0);
    const low = smooth(-4, 6, el) * sv, A = G.atmA.value; A.x = 3.6 / c.vis; A.y = c.k; A.z = c.base; A.w = c.top;
    const T = G.sunT.value, q = low * smooth(40, 4, el) * .8 + low * .12; T.x = this.sunC.r * q; T.y = this.sunC.g * q; T.z = this.sunC.b * q;
    const S = G.sunD.value; S.x = this.dir.x; S.y = this.dir.y; S.z = this.dir.z;
    // inside the cloud bank the sun is diffused
    const inC = c.k > .001 ? smooth(c.base, c.base + 120, cam.y) * smooth(c.top, c.top - 120, cam.y) * clamp(c.k * 90) : 0; this.inCloud = inC;
    const under = c.k > .001 && cam.y < c.top ? smooth(c.base + 80, c.base - 50, cam.y) * clamp(c.k * 70) * .75 : 0;
    const useMoon = el < -5, L = useMoon ? this.moonDir : this.dir; G.uSunI.value = useMoon ? 0 : low;
    this.sun.color.copy(this.sunC); this.sun.intensity = I * (useMoon ? (1 - ov * .9) : sv) * (1 - .85 * inC) * (1 - under) + this.flash * 2;
    const s = new THREE.Vector3(L.x, Math.max(L.y, .07), L.z).normalize(), tx = 2 * this.R / (this.q.shadow || 512);
    this.sun.target.position.set(Math.round(focus.x / tx) * tx, focus.y, Math.round(focus.z / tx) * tx); this.sun.position.copy(this.sun.target.position).addScaledVector(s, 200); this.sun.target.updateMatrixWorld();
    this.hemi.intensity = H * (1 - ov * .12) * (1 - .3 * c.rain) + this.flash * 1.5; this.hemi.color.copy(this.hor).lerp(this.zen, .45).multiplyScalar(1.25); this.hemi.color.lerp(new THREE.Color(1, 1, 1), .55 * (1 - this.night)); this.hemi.groundColor.setRGB(.34, .33, .25).multiplyScalar(.3 + this.hor.g); G.uCab.value.copy(this.hemi.color).multiplyScalar(this.hemi.intensity * .30 + .07 * this.night);
    this.exposure = lerp(lerp(3.3, 1.05, smooth(-10, 2, el)), .92, smooth(2, 25, el)) * lerp(1, 1.18, ov);
    this.rainMesh.visible = c.rain > .03; this.rainU.amt.value = c.rain; if (camVel) this.rainU.vel.value.copy(camVel); const rl = .22 + .7 * (this.hor.g); this.rainU.col.value.setRGB(rl * .9, rl * .95, rl);
    const key = [el > -14 ? Math.round(el * (Math.abs(el) < 10 ? 1 : .3)) : -99, Math.round(c.cover * 8), Math.round(c.rain * 4), Math.round(inC * 3)].join();
    if (key !== this.envKey && !this.flash && (!this.envT || performance.now() - this.envT > 1500)) { this.envKey = key; this.envT = performance.now(); this.bakeEnv(cam); }
  }
  bakeEnv(cam) {
    this.u.env.value = 1; this.trees.material.color.copy(this.hemi.color).multiply(new THREE.Color(.075, .105, .045)).multiplyScalar(this.hemi.intensity); this.trees.scale.y = cam.y > 1090 ? .45 : 1; this.ground.material.color.copy(this.hemi.color).multiply(new THREE.Color(.10, .13, .07)).multiplyScalar(this.hemi.intensity);
    const old = this.rt; this.rt = this.pm.fromScene(this.envScene, .02, .1, 100, { size: 128 }); this.u.env.value = 0; this.env = this.rt.texture;
    for (const m of this.envMats) { m.envMap = this.env; m.needsUpdate = !m._had; m._had = true; } old?.dispose();
  }
  useEnv(...m) { for (const x of m) { this.envMats.push(x); if (this.env) { x.envMap = this.env; x._had = true; } } }
}
