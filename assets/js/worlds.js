// Every world on the site is drawn here: the ones you fly through on the home
// page and the ones behind each project. One canvas can hold several at once.
//   world.items = [{ kind, z, a }]   z: -1 far ahead, 0 here, 1 flown past
import { M, VERT, LIGHT, PAL, program, loadModel, setLights, modelUrl, software, context, pacer, clamp, mix, smooth, damp, reduced } from './gl.js';

const { sin, cos, PI, sqrt, hypot, floor, random } = Math;
const COLOURS = `const vec3 PLUM=vec3(.149,.047,.192), MAG=vec3(.545,.176,.596), PINK=vec3(.80,.28,.62), CORAL=vec3(.95,.50,.30), CREAM=vec3(1.,.90,.80);
vec3 heat(float t){ t = clamp(t,0.,1.)*4.; vec3 c = mix(PLUM, MAG, clamp(t,0.,1.)); c = mix(c, PINK*.95, clamp(t-1.,0.,1.)); c = mix(c, CORAL, clamp(t-2.,0.,1.)); return mix(c, CREAM, clamp(t-3.,0.,1.)); }`;
const NOISE = `float h13(vec3 p){ p = fract(p*.1031); p += dot(p, p.zyx+31.32); return fract((p.x+p.y)*p.z); }
float vn(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(mix(h13(i),h13(i+vec3(1,0,0)),f.x),mix(h13(i+vec3(0,1,0)),h13(i+vec3(1,1,0)),f.x),f.y),mix(mix(h13(i+vec3(0,0,1)),h13(i+vec3(1,0,1)),f.x),mix(h13(i+vec3(0,1,1)),h13(i+vec3(1,1,1)),f.x),f.y),f.z); }
float fbm(vec3 p){ float s = 0., a = .5; for(int i=0;i<OCT;i++){ s += a*vn(p); p = p*2.03+vec3(1.7,9.2,3.1); a *= .5; } return s; }`.replace('OCT', software ? '3' : '4');
const QUAD = `out vec2 vP; uniform vec2 uHalf; void main(){ vec2 q = vec2(gl_VertexID&1, gl_VertexID>>1)*2.-1.; vP = q*uHalf; gl_Position = vec4(q,0.,1.); }`;

/* ---------- deep space ---------- */
const SPACE = COLOURS + NOISE + `in vec2 vP; out vec4 o; uniform float uTime, uTravel, uA;
void main(){ vec3 p = vec3(vP*.22, uTravel*.05 + uTime*.006); float n = .5*vn(p*2.2)+.27*vn(p*4.5+3.)+.14*vn(p*9.1+7.)+.03, m = vn(p*3.7+9.);
  vec3 c = vec3(.040,.018,.055) + PLUM*.75*smoothstep(.38,.85,n) + MAG*.16*smoothstep(.5,.95,n*m*1.9) + CORAL*.05*smoothstep(.55,.9,m)*n;
  c += (h13(vec3(gl_FragCoord.xy,1.))-.5)/160.; o = vec4(c*uA, uA); }`;

/* ---------- the sun ---------- */
const SUN = COLOURS + NOISE + `in vec2 vP; out vec4 o; uniform vec2 uC; uniform float uR, uTime, uA, uAct;
float loop_(vec2 p, float a, float s, float w){ vec2 d = vec2(cos(a),sin(a)), q = vec2(dot(p,d)-.985, dot(p,vec2(-d.y,d.x))); q.x *= .72;
  float e = abs(length(q)-s) + .012*vn(vec3(q*26.,uTime*1.4)); return exp(-e/w)*smoothstep(-.02,.03,q.x)*(.6+.4*vn(vec3(q*14.,uTime*2.2))); }
void main(){
  vec2 p = (vP-uC)/uR; float r = length(p); if(r > 3.4){ o = vec4(0.); return; }
  vec3 c = vec3(0.); float a = 0., t = uTime*.05;
  float px = fwidth(r)*1.5, disc = smoothstep(1.+px, 1.-px, r);
  if(r < 1.02){
    vec3 n = vec3(p, sqrt(max(0.,1.-r*r))); float s = uTime*.03; n.xz = mat2(cos(s),sin(s),-sin(s),cos(s))*n.xz;
    vec3 w = n*2.6 + vec3(0.,0.,t); float f = fbm(w + 1.7*vec3(vn(w*1.3+t*2.), vn(w*1.3+7.3), vn(w*1.3-t*2.+3.)));
    float fil = 1.-abs(2.*fbm(n*6.+vec3(t*1.5,0.,f*2.))-1.);              // bright filaments
    float spot = smoothstep(.66,.82, vn(n*3.1+4.7));
    float v = .30 + .75*(f-.30) + .42*pow(fil,5.) + .30*spot*fil;
    float mu = sqrt(max(0.,1.-r*r)); v *= mix(1.10,.86,mu); v += .20*pow(1.-mu,3.);
    v += uAct*.55*exp(-length(p-vec2(-.42,.38))*5.);
    c = heat(v)*disc; a = disc;
  }
  float ang = atan(p.y,p.x), ray = vn(vec3(cos(ang)*3.2, sin(ang)*3.2, t*1.6+r*.7)), fine = vn(vec3(cos(ang)*11., sin(ang)*11., t*2.));
  float cor = exp(-(max(r,1.)-1.)*mix(5.4,2.0,ray*ray*1.5))*(.48+.36*fine*ray); cor *= smoothstep(3.3,1.8,r);
  vec3 g = mix(CORAL, PINK, smoothstep(1.,1.7,r))*cor*(1.-disc);
  float L = loop_(p,2.45,.17+.10*uAct,.012+.012*uAct)*(1.+2.4*uAct) + loop_(p,2.62,.10,.010) + loop_(p,-2.7,.13,.010)*.8 + loop_(p,1.35,.09,.009)*.7 + loop_(p,.35,.12,.010)*.7;
  g += mix(CORAL,CREAM,.45)*L*.95;
  // an eruption: a bright shell racing away from the active region
  vec2 q = p-vec2(-.76,.66); float d = length(q), front = (1.-uAct)*2.6, sh = exp(-abs(d-front)*9.)*uAct*step(.001,uAct)*smoothstep(.1,.8,front)*smoothstep(-.2,.8,dot(normalize(q+1e-4),normalize(vec2(-.76,.66))));
  g += CREAM*sh*(.5+.7*fine) + mix(CORAL,CREAM,.6)*exp(-d*9.)*uAct*uAct*(.5+.8*fine);
  o = vec4((c+g)*uA, clamp(a+max(g.r,g.b)*.6,0.,1.)*uA); }`;

/* ---------- particles: one shader, four worlds ---------- */
const PV = `layout(location=0) in vec4 aS; layout(location=1) in vec3 aA; layout(location=2) in vec3 aB;
uniform mat4 uM, uVP; uniform float uKind, uTime, uMorph, uPx, uA, uAct; out float vI, vH;
const float RING[5] = float[5](.42,.74,1.12,1.60,2.25);
vec3 polar(float th, float ph){ return vec3(sin(th)*cos(ph), sin(th)*sin(ph), cos(th)); }
void main(){
  vec3 p; float I = 1., H = 0., S = 1.;
  if(uKind < 1.5){                                    // neutrons scattering off a powder sample
    if(aS.w < .60){
      float t = fract(aS.x + uTime*.10);
      if(t < .36){ float q = t/.36; p = vec3((aS.yz-.5)*.34, mix(-11.,0.,q)); I = .11; H = .95; S = .8; }
      else { float q = (t-.36)/.64; float through = step(aS.y,.16); int k = int(clamp(floor((aS.y-.16)/.84*5.),0.,4.));
        vec3 d = mix(polar(RING[k]+(fract(aS.w*57.)-.5)*.022, aS.z*6.2832), vec3((aS.zx-.5)*.05,1.), through);
        p = d*q*5.2; I = mix(.62*(1.-q*.45), .16, through); H = mix(.80-float(k)*.13, .95, through); }
    } else {                                          // the detector bank lights up along the same rings
      float th = mix(.25,2.60,floor(aS.x*52.)/52.), ph = floor(aS.z*150.)/150.*6.2832; p = polar(th,ph)*5.25;
      float gap = step(.10, fract(ph*6./6.2832)), hit = 0.; for(int k=0;k<5;k++) hit += exp(-pow((th-RING[k])/.036,2.));
      float fl = .55+.45*sin(uTime*2.3+aS.y*40.+ph*3.); I = gap*(.07 + hit*fl*1.35 + uAct*hit); H = .25 + hit*.50; S = 1.35 + hit*.5; }
  } else if(uKind < 2.5){                             // tomography: slice by slice
    float a = uTime*.35; vec3 v = aA*3.6; v.xz = mat2(cos(a),sin(a),-sin(a),cos(a))*v.xz;
    float plane = sin(uTime*.6)*1.95, near = exp(-abs(v.y-plane)*9.), done = smoothstep(.05,-.05,(v.y-plane)*sign(cos(uTime*.6)));
    if(aS.w < .30){ p = vec3(v.x*1.32, v.y*1.32, -3.4); I = .20 + near*.5; H = .30; S = .9; }       // its shadow on the detector
    else if(aS.w < .42){ vec2 g = (floor(aS.xy*vec2(56.,56.))/56.-.5); p = vec3(g.x*3.7, plane, g.y*3.7); float e = smoothstep(1.9,1.8,max(abs(p.x),abs(p.z))); I = .10*e + .25*exp(-abs(max(abs(p.x),abs(p.z))-1.78)*12.); H = .7; S = .8; }
    else { p = v; I = mix(.16,.52,done) + near*1.5; H = mix(.34,.62,done) + near*.35; S = 1. + near*.7; }
  } else if(uKind < 3.5){                             // sound field between speaker stacks
    if(aS.w < .80){ p = aA; float h = 0.; for(int i=0;i<8;i++){ float b = float(i)*.7854; float d = length(p.xz-4.6*vec2(cos(b),sin(b))); h += sin(d*3.4-uTime*3.2+float(i*i)*.9)/(1.+d*.42); }
      float R = length(p.xz); h *= .30*(1.+uAct*1.6); p.y = h*smoothstep(5.2,3.6,R) - 1.25; I = (.16+.62*smoothstep(-.35,.6,h))*smoothstep(5.2,3.9,R); H = .42+h*.75; S = 1.1; }
    else { p = aA; float k = .5+.5*sin(uTime*3.2-p.y*.6+aS.x*.7); I = .22+.55*k*k; H = .72; S = 1.; p.xz *= 1.+.012*k; }
  } else {                                            // shapes that turn into other shapes
    float m = smoothstep(0.,1.,clamp(uMorph*1.7-aS.x*.7,0.,1.)), arc = sin(m*3.1416);
    p = mix(aA,aB,m); vec3 w = aS.xyz*6.2832; p += arc*(.35+.9*aS.w)*vec3(sin(w.x+p.y*2.+uTime),cos(w.y+p.x*2.),sin(w.z+uTime)*1.3);
    p += .018*vec3(sin(uTime*1.3+w.x),cos(uTime*1.1+w.y),sin(uTime*.9+w.z)*3.); I = .62+.30*sin(uTime*1.6+w.x)-arc*.2; H = .45+.42*aS.y; }
  vec4 q = uVP*uM*vec4(p,1.); gl_Position = q; vI = I*uA*smoothstep(.4,1.8,q.w); vH = H; gl_PointSize = clamp(uPx*S*(.7+.6*aS.y)/max(q.w,.1),1.,uPx*.7); }`;
const PF = COLOURS + `in float vI, vH; out vec4 o; void main(){ float d = length(gl_PointCoord-.5)*2.; float a = smoothstep(1.,.15,d)*vI; if(a < .004) discard; o = vec4(heat(vH)*a*1.25, a*.35); }`;

/* ---------- stars that stretch when you travel ---------- */
const TV = `layout(location=0) in vec4 aS; uniform mat4 uVP; uniform float uTravel, uSpeed, uPx, uLine, uA; out float vA;
void main(){ vec3 p = vec3((aS.xy-.5)*34., 0.); float r = length(p.xy); p.xy *= max(1., 1.3/max(r,.01)); p.z = mod(aS.z*50.+uTravel, 50.)-42.;
  float d = 9.-p.z; vA = uA*smoothstep(50.,30.,d)*smoothstep(.2,3.,d)*(.35+.65*fract(aS.z*77.));
  if(uLine > .5){ p.z -= aS.w*uSpeed*2.6; vA *= clamp(uSpeed*1.1,0.,1.)*(1.-aS.w*.9); }
  gl_Position = uVP*vec4(p,1.); gl_PointSize = clamp(uPx*(.6+fract(aS.z*31.))/d,1.,5.); }`;
const TF = COLOURS + `in float vA; out vec4 o; void main(){ o = vec4(mix(CREAM,PINK,.18)*vA, vA*.3); }`;

const SHIP = LIGHT + `in vec3 vW, vN, vO; in float vAO, vK; out vec4 o; uniform float uTime, uA;
void main(){ vec3 N = normalize(vN); bool cell = vK > .5 && vK < 1.5 && abs(vO.x) > .64;
  vec3 alb = vK < .5 ? cPorc : cell ? vec3(.10,.03,.16) : cMetal*1.5; vec3 c = shade(vW, N, alb, cell ? .22 : .32, vK < .5 ? 0. : .65, vAO);
  if(cell){ vec2 g = abs(fract(vO.xy*vec2(16.,14.))-.5); c += cRim*.06*step(.44,max(g.x,g.y)); }
  c += cGlow*step(1.5,vK)*(1.+.5*sin(uTime*3.)); o = vec4(tone(c)*uA, uA); }`;

/* ---------- shapes for the morphing world ---------- */
const N_SHAPE = software ? 2600 : 7000;
function fromText(text, font = '700 200px "Hanken Grotesk","Noto Sans SC","PingFang SC","Microsoft YaHei",sans-serif') {
  const c = document.createElement('canvas'); c.width = 720; c.height = 300; const g = c.getContext('2d', { willReadFrequently: true });
  g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 360, 155, 690);
  const d = g.getImageData(0, 0, 720, 300).data, px = []; for (let y = 0; y < 300; y += 2) for (let x = 0; x < 720; x += 2) if (d[(y * 720 + x) * 4 + 3] > 120) px.push([x, y]);
  let x0 = 1e9, x1 = 0; px.forEach(p => { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); }); const k = Math.min(4.2 / (x1 - x0 || 1), 1 / 62);
  const o = new Float32Array(N_SHAPE * 3); for (let i = 0; i < N_SHAPE; i++) { const p = px[floor(random() * px.length)] || [360, 150]; o.set([(p[0] + random() * 2 - (x0 + x1) / 2) * k, (155 - p[1] + random() * 2) * k, (random() - .5) * .5], i * 3); } return o;
}
function fromDots(list) {                             // [[x, y, r], ...] each becomes a little ball
  const w = list.map(d => d[2] ** 2), sum = w.reduce((a, b) => a + b, 0), o = new Float32Array(N_SHAPE * 3); let i = 0;
  list.forEach((d, j) => { const n = j === list.length - 1 ? N_SHAPE - i : Math.round(N_SHAPE * w[j] / sum); for (let k = 0; k < n && i < N_SHAPE; k++, i++) { const z = random() * 2 - 1, a = random() * 6.283, s = sqrt(1 - z * z); o.set([d[0] + d[2] * s * cos(a), d[1] + d[2] * s * sin(a), d[2] * z], i * 3); } }); return o;
}
const ferrers = rows => { const s = .56, w = rows[0], h = rows.length; return fromDots(rows.flatMap((n, y) => Array.from({ length: n }, (_, x) => [(x - (w - 1) / 2) * s, ((h - 1) / 2 - y) * s, .21]))); };
const face = () => fromDots([...Array.from({ length: 56 }, (_, i) => { const a = i / 56 * 6.283, c = cos(a), s = sin(a), q = 1 / Math.pow(c ** 4 + s ** 4, .25); return [c * q * 1.75, s * q * 1.2, .085]; }), [-.62, .12, .30], [.62, .12, .30], [0, 1.62, .15], [0, 1.38, .06], ...[-2, -1, 0, 1, 2].map(i => [i * .13, -.52 + .035 * i * i, .07])]);
const SHAPES = {
  glyph: () => [() => fromText('你好'), () => fromText('</>'), face, () => fromText('文')],
  code: () => ['{ }', '</>', '01'].map(s => () => fromText(s)),
  dots: () => [[6, 5, 4, 3, 2, 1], [7, 5, 4, 3, 1, 1], [5, 5, 5, 3, 2, 1], [8, 6, 4, 2, 1], [6, 6, 3, 3, 3]].map(r => () => ferrers(r)),
};

export async function initWorld(canvas, kinds) {
  const gl = context(canvas); if (!gl) throw Error('no webgl2');
  const size = pacer(canvas, gl, 1.4, .5), quad = gl.createVertexArray(), FOV = .5, prog = { space: program(gl, QUAD, SPACE), stars: program(gl, TV, TF) };
  const rnd = n => Float32Array.from({ length: n }, random), clouds = {}, loading = {}; let ship = null, craft = null;
  const buf = (loc, data, n, use = gl.STATIC_DRAW) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, use); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, n, gl.FLOAT, false, 0, 0); return b; };
  const add = k => loading[k] ??= load(k).catch(e => { delete loading[k]; throw e; });     // each kind is fetched and built once
  async function load(k) {
    if (k === 'sun' || k === 'sound') { craft ??= loadModel(gl, modelUrl('satellite')); prog.ship ??= program(gl, VERT, SHIP); ship = await craft; }
    if (k === 'sun') { prog.sun ??= program(gl, QUAD, SUN); return; }
    prog.pts ??= program(gl, PV, PF); const c = { morph: 1, at: 0, hold: 3.2 }, breath = () => new Promise(r => setTimeout(r, 24));
    let src; if (k === 'scan') src = new Int16Array(await (await fetch(new URL('../models/scan.bin', import.meta.url))).arrayBuffer());  // the little pilot, x-rayed
    if (SHAPES[k]) await document.fonts?.load('700 40px "Hanken Grotesk"').catch(() => {});
    if (SHAPES[k]) { c.shapes = []; for (const make of SHAPES[k]()) { c.shapes.push(make()); await breath(); } }   // one at a time, so scrolling never waits
    c.vao = gl.createVertexArray(); gl.bindVertexArray(c.vao);
    if (k === 'beam') { c.n = software ? 5000 : 18000; buf(0, rnd(c.n * 4), 4); c.id = 1; }
    else if (k === 'scan') { c.n = software ? 5000 : src.length / 3; buf(0, rnd(c.n * 4), 4); buf(1, Float32Array.from(src.subarray(0, c.n * 3), v => v / 32767), 3); c.id = 2; }
    else if (k === 'sound') {
      const g = software ? 74 : 124, a = [], q = []; for (let i = 0; i < g; i++) for (let j = 0; j < g; j++) { const x = (i / (g - 1) - .5) * 10.4, z = (j / (g - 1) - .5) * 10.4; if (hypot(x, z) < 5.2) { a.push(x, 0, z); q.push(random(), random(), random(), .4); } }
      for (let b = 0; b < 16; b++) { const t = b / 16 * 2 * PI + .196; for (let y = 0; y < 26; y++) for (let w = 0; w < 8; w++) { const o = (w / 7 - .5) * 1.15; a.push(cos(t) * 5.6 - sin(t) * o, y * .15 - 1.25, sin(t) * 5.6 + cos(t) * o); q.push(random(), random(), random(), .9); } }
      c.n = a.length / 3; buf(0, new Float32Array(q), 4); buf(1, new Float32Array(a), 3); c.id = 3;
    } else { c.n = N_SHAPE; buf(0, rnd(c.n * 4), 4); c.a = buf(1, c.shapes[0], 3, gl.DYNAMIC_DRAW); c.b = buf(2, c.shapes[0], 3, gl.DYNAMIC_DRAW); c.id = 4; }
    gl.bindVertexArray(null); clouds[k] = c;
  }
  const SN = software ? 500 : 1100, sv = gl.createVertexArray(), sd = new Float32Array(SN * 8);
  for (let i = 0; i < SN; i++) { const a = [random(), random(), random()]; sd.set([...a, 0, ...a, 1], i * 8); } gl.bindVertexArray(sv); buf(0, sd, 4); gl.bindVertexArray(null);

  const st = { t: random() * 20 + 5, travel: 0, last: 0, speed: 0, px: 0, py: 0, mx: 0, my: 0, act: 0, sun: null };
  addEventListener('pointermove', e => { st.px = e.clientX / innerWidth * 2 - 1; st.py = e.clientY / innerHeight * 2 - 1; }, { passive: true });
  const world = {
    items: [], travel: 0, alpha: 1, side: 1, st, size, add, get dead() { return dead; },
    // the first draw of anything makes the driver compile it, so do that before it is needed
    rehearse(kind) { if (dead) return; const keep = world.items; world.items = [{ kind, z: 0, a: 1 }]; frame(.001); world.items = keep; size.done(performance.now()); },
    // a still of this very moment, so the next page can open on it
    snapshot() { frame(.001); const c = document.createElement('canvas'), k = Math.min(1, 1400 / canvas.width); c.width = canvas.width * k; c.height = canvas.height * k; c.getContext('2d').drawImage(canvas, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', .85); },
    act() { st.act = 1; if (reduced.matches) world.still(); for (const c of Object.values(clouds)) if (c.shapes) c.hold = 0; },
    hitSun(x, y) { if (!st.sun) return false; const h = innerHeight / 2 / st.sun[3]; return hypot((x - innerWidth / 2) / h - st.sun[0], (innerHeight / 2 - y) / h - st.sun[1]) < st.sun[2]; },
  };

  function frame(dt) {
    const asp = size.fit(), half = Math.tan(FOV / 2) * 9, W = half * asp, wide = innerWidth > 860, t = st.t += dt;
    st.mx = damp(st.mx, reduced.matches ? 0 : st.px, 2.5, dt); st.my = damp(st.my, reduced.matches ? 0 : st.py, 2.5, dt); st.act = Math.max(0, st.act - dt * .34);
    st.speed = damp(st.speed, clamp(Math.abs(world.travel - st.last) / dt * .055, 0, 3.2), 7, dt); st.last = world.travel; if (reduced.matches) st.speed = 0;
    const travel = world.travel + t * .35, A = world.alpha;
    const VP = M.chain(M.persp(FOV, asp, .3, 80), M.t(0, 0, -9), M.ry(st.mx * .035), M.rx(st.my * .025));
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.disable(gl.DEPTH_TEST);
    let g = prog.space; gl.useProgram(g.p); gl.bindVertexArray(quad); gl.uniform2f(g.u.uHalf, W, half); gl.uniform1f(g.u.uTime, t); gl.uniform1f(g.u.uTravel, travel); gl.uniform1f(g.u.uA, A); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    g = prog.stars; gl.useProgram(g.p); gl.bindVertexArray(sv); gl.uniformMatrix4fv(g.u.uVP, false, VP); gl.uniform1f(g.u.uTravel, travel); gl.uniform1f(g.u.uSpeed, st.speed); gl.uniform1f(g.u.uPx, canvas.height * .022); gl.uniform1f(g.u.uA, A);
    gl.uniform1f(g.u.uLine, 0); gl.drawArrays(gl.POINTS, 0, SN * 2); if (st.speed > .03) { gl.uniform1f(g.u.uLine, 1); gl.drawArrays(gl.LINES, 0, SN * 2); }
    st.sun = null;
    for (const it of world.items) {
      const a = it.a * A; if (a < .004) continue;
      const z = it.z < 0 ? it.z * 34 : it.z * 9.4, ox = wide ? W * .46 * (it.side ?? world.side) : 0, oy = wide ? 0 : half * (it.lift ?? .42), fit = wide ? Math.min(1, W / 3.4) : Math.min(.72, W / 1.75);
      if (it.kind === 'sun') { if (!prog.sun || !ship) continue;
        const k = 9 / Math.max(.35, 9 - z), R = 1.62 * fit * k, cx = (ox * 1.08 + st.mx * -.08) * k, cy = (oy + st.my * .06) * k;
        g = prog.sun; gl.useProgram(g.p); gl.bindVertexArray(quad); gl.uniform2f(g.u.uHalf, W, half); gl.uniform2f(g.u.uC, cx, cy); gl.uniform1f(g.u.uR, R); gl.uniform1f(g.u.uTime, t); gl.uniform1f(g.u.uA, a); gl.uniform1f(g.u.uAct, st.act); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        if (a > .5) st.sun = [cx, cy, R, half];
        const q = M.chain(M.t(ox * 1.08 + ((wide ? -1.45 : -.98) + sin(t * .21) * .16) * fit, oy + (-.98 + sin(t * .33) * .08) * fit, z + 1.1), M.ry(2.45 + sin(t * .17) * .22), M.rx(.30), M.rz(.20 + sin(t * .23) * .06), M.s(.46 * fit)); body(q, a, VP, t);
      } else if (clouds[it.kind]) {
        const c = clouds[it.kind]; if (c.shapes) morph(c, dt);
        const sc = { beam: .31, scan: .80, sound: .345, glyph: .72, dots: .95, code: 1.05 }[it.kind] * fit * (!wide && it.kind === 'scan' ? .74 : 1);
        const tilt = { beam: M.chain(M.ry(-.62 + st.mx * .12), M.rx(.20)), scan: M.rx(.16), sound: M.chain(M.rx(.46), M.ry(t * .07)), code: M.ry(sin(t * .3) * .3) }[it.kind] || M.chain(M.ry(sin(t * .35) * .34 + st.mx * .15), M.rx(sin(t * .27) * .10));
        const m = M.chain(M.t(ox, oy, z), tilt, M.s(sc)); g = prog.pts; gl.useProgram(g.p); gl.bindVertexArray(c.vao); if (it.kind === 'beam') { gl.vertexAttrib3f(1, 0, 0, 0); gl.vertexAttrib3f(2, 0, 0, 0); }
        gl.uniformMatrix4fv(g.u.uVP, false, VP); gl.uniformMatrix4fv(g.u.uM, false, m); gl.uniform1f(g.u.uKind, c.id); gl.uniform1f(g.u.uTime, t); gl.uniform1f(g.u.uMorph, c.morph); gl.uniform1f(g.u.uA, a * (it.kind === 'code' ? .5 : 1)); gl.uniform1f(g.u.uAct, st.act);
        gl.uniform1f(g.u.uPx, size.h * ({ scan: .105, glyph: .105, code: .1, dots: .10 }[it.kind] || .085) * (wide ? 1 : fit * 1.05)); gl.drawArrays(gl.POINTS, 0, c.n);
        if (it.kind === 'sound') body(M.chain(M.t(ox, oy, z), tilt, M.t(0, .55 + sin(t * .8) * .06, 0), M.rz(sin(t * 38) * .012 * (.4 + st.act)), M.s(sc * 1.55)), a, VP, t);
      }
    }
    gl.bindVertexArray(null); size.show();
  }
  function body(m, a, VP, t) {
    const g = prog.ship; gl.useProgram(g.p); gl.enable(gl.DEPTH_TEST); setLights(gl, g.u, [0, 0, 9], PAL.dark); gl.uniformMatrix4fv(g.u.uVP, false, VP); gl.uniformMatrix4fv(g.u.uM, false, m); gl.uniform1f(g.u.uScale, ship.scale); gl.uniform1f(g.u.uTime, t); gl.uniform1f(g.u.uA, a); ship.parts.satellite.draw(); gl.disable(gl.DEPTH_TEST);
  }
  function morph(c, dt) {
    if (c.morph < 1) { c.morph = Math.min(1, c.morph + dt * .55); return; }
    if (reduced.matches || (c.hold -= dt) > 0) return;
    const from = c.shapes[c.at]; c.at = (c.at + 1) % c.shapes.length; c.hold = 3.4; c.morph = 0;
    gl.bindBuffer(gl.ARRAY_BUFFER, c.a); gl.bufferSubData(gl.ARRAY_BUFFER, 0, from); gl.bindBuffer(gl.ARRAY_BUFFER, c.b); gl.bufferSubData(gl.ARRAY_BUFFER, 0, c.shapes[c.at]);
  }
    let last = 0, dead = false;
  world.tick = now => { if (dead || !size.ready(now)) return; const dt = clamp((now - last) / 1000, .001, .1); last = now; frame(dt); size.done(now); };
  world.still = () => requestAnimationFrame(() => { st.t = 12; st.last = world.travel; if (!dead) frame(.001); });
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); dead = true; canvas.style.display = 'none'; });
  await Promise.all(kinds.map(add));
  return world;
}
