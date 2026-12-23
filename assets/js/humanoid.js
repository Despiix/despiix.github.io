// The robot in the middle of the experience section: a Booster T2 standing on
// one leg. Its head watches the pointer. Push it and it loses its balance,
// flails, and catches itself again. Grab it and it spins like a top.
import { M, program, loadModel, modelUrl, context, pacer, clamp, damp, reduced, software, losses } from './gl.js';

const VERT = `
layout(location=0) in vec3 aP; layout(location=1) in vec2 aX; layout(location=2) in vec3 aN;
uniform mat4 uM, uVP, uLight; uniform float uScale; out vec3 vW, vN, vO, vS; out float vAO; flat out float vK;
void main(){ vO = aP * uScale; vec4 w = uM * vec4(vO, 1.); vW = w.xyz; vN = mat3(uM) * aN; vAO = aX.x / 255.; vK = aX.y;
  vS = (uLight * vec4(vW + normalize(vN) * .006, 1.)).xyz * .5 + .5; gl_Position = uVP * w; }`;
const FRAG = `
precision highp sampler2DShadow;
in vec3 vW, vN, vO, vS; in float vAO; flat in float vK; out vec4 o;
uniform vec3 uCam, uKey, uFill, uRimA, uRimB, cKey, cFill, cRim, cSky, cGround, uSeam; uniform vec4 uDot[2]; uniform float uGold, uShut; uniform sampler2DShadow uShadow; uniform int uSkip;
uniform vec4 uBoneA[10]; uniform vec3 uBoneB[10];
float hash(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(.06711056,.00583715)))); }
float lit(){
#ifdef HQ
  float a = hash(gl_FragCoord.xy) * 6.283, s = 0.; for(int i = 0; i < 12; i++){ float r = sqrt((float(i)+.5)/12.) * .0052, t = a + float(i)*2.39996; s += texture(uShadow, vec3(vS.xy + vec2(cos(t),sin(t))*r, vS.z - .0025)); } return s / 12.;
#else
  return 1.;
#endif
}
// how much the other limbs block the sky around this point
float open(vec3 P, vec3 N){ float a = 1.;
#ifdef HQ
  for(int i = 0; i < 10; i++){ if((uSkip >> i & 1) == 1) continue; vec3 A = uBoneA[i].xyz, B = uBoneB[i] - A; vec3 d = A + B*clamp(dot(P-A,B)/dot(B,B),0.,1.) - P; float l = length(d), r = uBoneA[i].w;
    a *= 1. - .85*clamp(dot(N,d)/l*.6+.4,0.,1.)*min(1., r*r/(l*l)); }
#endif
  return a; }
float ggx(float nh, float r){ float a = r*r, d = nh*nh*(a*a-1.)+1.; return a*a/(3.1416*d*d); }
// a softbox seen in a surface of roughness b
float soft(vec3 R, vec3 c, vec2 h, float b){ vec3 u = normalize(cross(vec3(0,1,0), c)), v = cross(c, u); float f = dot(R,c); vec2 p = abs(vec2(dot(R,u), dot(R,v)) / max(f,.05)); vec2 q = smoothstep(h+b, h-b, p); return q.x*q.y*smoothstep(0.,.3,f); }
vec3 metal(vec3 P, vec3 N, vec3 alb, float rough, float m, float ao, float sh){
  vec3 V = normalize(uCam-P); float nv = clamp(dot(N,V),.001,1.); vec3 R = reflect(-V,N);
  vec3 dx = dFdx(N), dy = dFdy(N); rough = min(1., sqrt(rough*rough + min(.25, 1.5*(dot(dx,dx)+dot(dy,dy)))));      // keeps tight curves from sparkling
  vec3 F0 = mix(vec3(.04), alb, m), F = F0 + (max(vec3(1.-rough),F0)-F0)*pow(1.-nv,5.), H = normalize(uKey+V);
  float k = max(dot(N,uKey),0.), f = max(dot(N,uFill)*.6+.4,0.);
  vec3 dif = cKey*k*sh*1.9 + cFill*f*f*.55*ao + mix(cGround,cSky,N.y*.5+.5)*.75*ao;
  float b = .18 + rough*.75; vec3 e = mix(cGround, cSky, smoothstep(-.9,.9,R.y))*.85 + cKey*soft(R,uKey,vec2(.42,.62),b)*2.6*mix(.35,1.,sh) + cFill*soft(R,uFill,vec2(.22,.95),b)*1.5;
  vec3 s = F*e*ao*1.15 + cKey*F*ggx(max(dot(N,H),0.),rough)*k*sh*.9;
  float g = pow(1.-nv,4.2); vec3 rim = cRim*g*(smoothstep(-.1,.9,dot(N,uRimA)) + .75*smoothstep(-.1,.9,dot(N,uRimB)))*mix(.35,1.,ao);
  return alb*(1.-m*.72)*dif + s + rim; }
vec3 tone(vec3 c){ c = c*(2.51*c+.03)/(c*(2.43*c+.59)+.14); return pow(clamp(c,0.,1.), vec3(1./2.2)); }
void main(){ vec3 N = normalize(vN), c; float k = vK, ao = vAO * open(vW, N), sh = lit();
  if(k < .5 || k > 4.5){                             // silver and grey shells
    vec3 alb = mix(k < .5 ? vec3(.33,.34,.365) : vec3(.105,.108,.120), vec3(.95,.55,.16), uGold);
    float px = length(fwidth(vO)); vec3 d = abs(vec3(vO.y)-uSeam); float line = min(d.x,min(d.y,d.z)), cut = 1. - smoothstep(.0007, .0007+px, line);
    for(int i = 0; i < 2; i++){ float r = distance(vO, uDot[i].xyz); cut = max(cut, 1. - smoothstep(uDot[i].w, uDot[i].w+px, r)); }
    c = metal(vW, N, alb, k < .5 ? .42 : .46, mix(k < .5 ? .55 : .7, .92, uGold), ao, sh) * (1. - .82*cut);
  } else if(k < 1.5) c = metal(vW, N, vec3(.022,.022,.026), .42, .4, ao, sh);                                    // joints
  else if(k < 3.5) c = mix(vec3(1.6,1.52,1.42), vec3(.02), smoothstep(-.0006,.0006, abs(vO.y-.0975) - (.0262*(1.-uShut)+.0012)));   // eyes
  else c = metal(vW, N, vec3(.004), .16, .0, 1., sh);                                                            // black face
  o = vec4(tone(c) + (hash(gl_FragCoord.xy+7.)-.5)/255., 1.); }`;
const DV = `layout(location=0) in vec3 aP; uniform mat4 uM, uLight; uniform float uScale; void main(){ gl_Position = uLight * uM * vec4(aP*uScale, 1.); }`;
const FV = `out vec2 vP; uniform mat4 uVP; void main(){ vec2 q = vec2(gl_VertexID&1, gl_VertexID>>1)*2.-1.; vP = q*.95; gl_Position = uVP*vec4(vP.x,0.,vP.y,1.); }`;
// the glowing ring, and a shadow that gets softer the higher a limb is
const FF = `in vec2 vP; out vec4 o; uniform vec3 cGlow; uniform vec4 uB[5]; uniform float uA;
float hash(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(.06711056,.00583715)))); }
void main(){ float r = length(vP), w = fwidth(r)*1.2; float ring = smoothstep(.004+w,.004,abs(r-.46))*.85 + smoothstep(.002+w,.002,abs(r-.50))*.5;
  float glow = exp(-abs(r-.46)*26.)*.16, pool = exp(-r*r*9.)*.26*smoothstep(.6,.2,r), s = 0.; vec3 c = pow(cGlow,vec3(.4545));
  for(int i = 0; i < 5; i++){ float d = distance(vP, uB[i].xy); s = 1. - (1.-s)*(1. - uB[i].w*exp(-d*d/(uB[i].z*uB[i].z))); } s *= uA;
  float l = ring + glow + pool; o = vec4(c*l*(1.-s*.8), min(1., l*.85 + s*(1.-l*.5))) + (hash(gl_FragCoord.xy)-.5)/255.*step(.002,l+s); }`;
// neutral metal in a sunset: cool sky, warm edges
const DUSK = { glow: [1, .19, .045], cKey: [1, .93, .86], cFill: [.36, .44, .66], cRim: [1.9, .72, .27], cSky: [.34, .40, .53], cGround: [.20, .095, .07], sh: .62 };
const DAY = { ...DUSK, cKey: [1.15, 1.08, 1.0], cFill: [.60, .62, .72], cRim: [.75, .36, .20], cSky: [.62, .64, .70], cGround: [.42, .27, .21], sh: .30 };

const { hypot, abs, sin, cos, min, max } = Math, norm = v => { const l = hypot(...v) || 1; return v.map(x => x / l); }, dot = (a, b) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2];
const toward = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
// a limb hanging from p along "dir", with its outer side turned toward "out"
function limb(p, dir, out, s) {
  const y = norm(dir).map(v => -v), h = out.map(v => v * s), k = dot(h, y), x = norm(h.map((v, i) => v - y[i] * k)), z = [x[1]*y[2]-x[2]*y[1], x[2]*y[0]-x[0]*y[2], x[0]*y[1]-x[1]*y[0]];
  return M.mul(new Float32Array([...x, 0, ...y, 0, ...z, 0, ...p, 1]), M.s(s, 1, 1));
}
// x: the robot's left, y: up, z: the way it faces. Directions are read off the photo.
// e: how much it is flailing (0 to 1), f: where the arms are in their swing, wx and wz: lean of the whole body, spin: turned how far
function strike(e = 0, f = 0, wx = 0, wz = 0, spin = 0) {
  const cs = cos(spin), sn = sin(spin), lx = wx * cs - wz * sn, lz = wx * sn + wz * cs;    // it leans the way the room says, whichever way it faces
  const out = [], tilt = -.10, bend = .42 * e, root = M.chain(M.t(-.100, .876 - .8 * (1 - cos(bend)) + .035 * cos(tilt) - .100 * sin(tilt), 0), M.rz(tilt + lx * .35 * e));
  const tor = M.chain(root, M.t(0, .100, 0), M.ry(.06), M.rz(-.15 + lx * .9), M.rx(-.05 - lz * .8 + .16 * e), M.s(1, .86, 1)); out.push(['pelvis', root], ['torso', tor]);
  const arm = (s, up, fore, hand, wide, hinge, back) => {
    const q = f + (s > 0 ? 0 : 2.3), g = .85 * e;                                       // windmilling to stay up
    up = toward(norm(up), norm([s * 1.0, .15 + .55 * sin(q), .10 + .55 * cos(q)]), g); fore = toward(norm(fore), norm([s * .75, .45 + .60 * sin(q - .7), .15 + .55 * cos(q - .7)]), g); hand = toward(norm(hand), norm([s * .8, .35 + .8 * sin(q - 1.2), .5 * cos(q - 1.2)]), g);
    const a = limb(M.apply(tor, s * .200, .345, 0), up, wide, s), b = limb(M.apply(a, 0, -.275, 0), fore, hinge, s); out.push(['upperarm', a], ['forearm', b], ['hand', limb(M.apply(b, 0, -.268, 0), hand, back, s)]);
  };
  arm(-1, [-.77, .13, .60], [.40, .86, -.30], [.55, .70, -.43], [-.1, 1, .1], [-.6, .1, -.75], [-.50, .75, .40]);
  arm(1, [.27, -.62, .74], [-.66, .52, .52], [-.72, .40, .56], [1, .1, .1], [.55, .6, .1], [.10, 1, -.05]);
  const leg = (th, sh, side, yaw, pitch, s) => {
    const a = limb(M.apply(root, s * .100, -.035, 0), th, [side, 0, .1], 1), b = limb(M.apply(a, 0, -.400, 0), sh, [side, 0, .1], 1), k = M.apply(b, 0, -.400, 0);
    out.push(['thigh', a], ['shin', b], ['foot', M.chain(M.t(...k), M.ry(yaw), M.rx(pitch))]); return k;
  };
  const down = [sin(.42) * sin(bend), -cos(bend), cos(.42) * sin(bend)], ankle = leg(down, [-down[0], down[1], -down[2]], -1, .42, 0, 1), kick = .16 * sin(f * .8) * e;
  leg(toward(norm([-.10, .66, .74]), norm([-.42, -.30 + kick, .85]), .8 * e), toward(norm([-.16, -.87, .42]), norm([-.30, -.90, -.05 + kick * 2]), .8 * e), 1, -.25, .28 - .2 * e, -1);
  // the whole body tips over the ankle it stands on, only the shoe stays put
  const tip = M.chain(M.t(...ankle), M.rx(lz), M.rz(-lx), M.t(-ankle[0], -ankle[1], -ankle[2]));
  out.forEach((p, i) => { if (i !== 10) p[1] = M.mul(tip, p[1]); }); out[10][1] = M.chain(M.t(...ankle), M.rx(lz * .3), M.rz(-lx * .3), M.ry(.42));
  if (spin) { const Y = M.chain(M.t(ankle[0], 0, ankle[2]), M.ry(spin), M.t(-ankle[0], 0, -ankle[2])); for (const p of out) p[1] = M.mul(Y, p[1]); }
  return { out, neck: M.apply(out[1][1], 0, .462, 0), at: (i, y) => M.apply(out[i][1], 0, y, 0) };
}
// limbs as simple capsules, for the soft shade they cast on each other: part, from, to, radius
const BONES = [[0, -.03, .05, .11], [1, .14, .36, .125], [2, 0, -.27, .048], [3, 0, -.25, .040], [5, 0, -.27, .048], [6, 0, -.25, .040], [8, -.02, -.38, .058], [11, -.02, -.38, .058], [12, -.02, -.36, .046], [14, .06, .15, .085]];
const near = { 0: [0, 1, 8, 11], 1: [0, 1, 2, 5, 14], 2: [1, 2, 3], 3: [2, 3, 4], 4: [3, 4], 5: [1, 5, 6], 6: [5, 6, 7], 7: [6, 7], 8: [0, 8, 9], 9: [8, 9, 10], 10: [9], 11: [0, 11, 12], 12: [11, 12, 13], 13: [12], 14: [14] };
const SKIP = Object.fromEntries(Object.entries(near).map(([k, v]) => [k, BONES.reduce((m, b, i) => v.includes(b[0]) ? m | 1 << i : m, 0)]));

export async function initHumanoid(canvas) {
  const gl = context(canvas); if (!gl) throw Error('no webgl2');
  const hq = !software && !losses.n, main = program(gl, VERT, (hq ? '#define HQ\n' : '') + FRAG), depth = hq && program(gl, DV, 'void main(){}'), floor = program(gl, FV, FF), nov = gl.createVertexArray();
  const model = await loadModel(gl, modelUrl('humanoid')), P = model.parts, size = pacer(canvas, gl, 2), stage = canvas.parentElement, SM = 1536;
  const tex = gl.createTexture(), fb = gl.createFramebuffer(); gl.bindTexture(gl.TEXTURE_2D, tex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, hq ? SM : 1, hq ? SM : 1);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, tex, 0); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  const SEAM = { upperarm: [-.135, 9, 9], forearm: [-.120, 9, 9], thigh: [-.115, 9, 9] }, NONE = [9, 9, 9, 0, 9, 9, 9, 0];
  const DOTS = { upperarm: [.036, -.165, .026, .0036, .036, -.105, .030, .0036], forearm: [.030, -.085, .026, .0034, .026, -.150, .024, .0034], thigh: [.040, -.150, .040, .0042, .036, -.235, .038, .0042] };
  const TURN = .66, aim = (az, up) => [sin(TURN + az) * cos(up), sin(up), cos(TURN + az) * cos(up)], KEY = aim(-.80, .80), FILL = aim(1.15, .15), RIMA = aim(2.35, .35), RIMB = aim(-2.2, .10);
  // the key light's own view, for its shadows
  const u = norm([KEY[2], 0, -KEY[0]]), v = [KEY[1]*u[2]-KEY[2]*u[1], KEY[2]*u[0]-KEY[0]*u[2], KEY[0]*u[1]-KEY[1]*u[0]], C = [-.05, .85, .1], E = 1.12, D = 1.7;
  const LIGHTM = new Float32Array([u[0]/E, v[0]/E, -KEY[0]/D, 0, u[1]/E, v[1]/E, -KEY[1]/D, 0, u[2]/E, v[2]/E, -KEY[2]/D, 0, -dot(u, C)/E, -dot(v, C)/E, dot(KEY, C)/D, 1]);
  const st = { yaw: .30, pitch: .04, toYaw: .30, toPitch: .04, gold: 0, goldT: 0, shut: 0, dirty: true, vis: false, x: 0, z: 0, vx: 0, vz: 0, e: 0, f: 0, rested: true, still: 0, shake: 0, spin: 0, vs: 0, whirl: 0, top: 0, held: false, home: false, aim: .30 };
  let pose = strike();

  // Turning on the standing foot: free while held, then it coasts on friction and, left alone, comes back to face front.
  let back = 0; const front = () => Math.round(st.spin / 6.2832) * 6.2832;
  function turn(dt) {
    if (!st.held) {
      if (st.home) { const g = front() - st.spin; st.vs += (g * 9 - st.vs * 5.4) * dt; if (abs(g) < .002 && abs(st.vs) < .01) { st.spin = st.vs = 0; st.home = false; } }
      else { const v = abs(st.vs); st.vs = Math.sign(st.vs) * max(0, v - (v * .75 + .5) * dt); }
      st.spin += st.vs * dt;
    }
    const v = abs(st.vs); st.top = max(st.top, v); st.whirl = damp(st.whirl, st.home ? 0 : clamp((v - 2.5) / 9), 5, dt);
    if (!st.held && st.top > 9 && v < 2.6) { st.top = 0; const a = Math.random() * 6.28; st.vx += 1.5 * cos(a); st.vz += 1.5 * sin(a); canvas.dispatchEvent(new CustomEvent('dizzy')); }   // too many turns
    if (!st.held && !st.home && !v) { st.top = 0; if (st.spin && !back) back = setTimeout(() => { back = 0; if (!st.held && !st.vs) { st.home = true; st.rested = false; wake(); } }, 3500); }
    return !st.held && !v && !st.home && st.whirl < .003;
  }
  function balance(dt) {
    const settled = turn(dt);
    // scrolling shakes the floor: a lean against it, plus a nervous little side-to-side
    if (st.shake) { const a = clamp(st.shake / innerHeight, -.5, .5), k = clamp(.55 - hypot(st.vx, st.vz), 0, .55) / .55; st.shake = 0; st.vx += (a * .9 + abs(a) * 1.5 * sin(st.f * 1.3)) * k; st.vz += (abs(a) * 1.1 * cos(st.f * .9) - a * .5) * k; }
    const w = 4.6, c = 2 * .20 * w;                                                     // a springy ankle: over, back past the middle, and settle
    for (let n = Math.ceil(dt / .008), h = dt / n; n--;) { st.vx += (-w * w * st.x - c * st.vx) * h; st.vz += (-w * w * st.z - c * st.vz) * h; st.x += st.vx * h; st.z += st.vz * h; }
    const far = hypot(st.x, st.z) / .44; if (far > 1) { st.x /= far; st.z /= far; st.vx *= .8; st.vz *= .8; }      // never quite falls, however hard it is pushed
    const energy = min(1, hypot(st.x, st.z, st.vx / w, st.vz / w) / .26); st.e = damp(st.e, energy < .08 ? 0 : energy, energy > st.e ? 11 : 3.4, dt); st.f += dt * (4 + 7 * st.e) * (1 - .85 * st.whirl);
    if (st.e < .003 && energy < .012) { st.x = st.z = st.vx = st.vz = st.e = 0; if (settled) { st.whirl = 0; st.rested = true; } }
    pose = strike(max(st.e, st.whirl * .62), st.f, st.x, st.z, st.spin);
  }
  function frame(dt, sharp) {
    if (!st.rested) balance(dt);
    const a = st.toYaw - st.spin, rel = a - Math.round(a / 6.2832) * 6.2832; st.aim = st.spin ? clamp(rel, -.75, 1.25) * (1 - st.whirl) : st.toYaw;      // the neck only turns so far
    st.seen = st.toYaw;
    st.yaw = damp(st.yaw, st.aim, 7, dt); st.pitch = damp(st.pitch, st.toPitch, 7, dt); st.gold = damp(st.gold, st.goldT, 3, dt); st.shut = max(0, st.shut - dt * 2.6);
    const asp = size.fit(sharp), wide = stage.clientWidth / (canvas.clientHeight || 1), pal = document.documentElement.getAttribute('data-theme') === 'dark' ? DUSK : DAY, fov = .36, el = .05, Y = .868;
    const dist = max(2.03, 1.25 / wide) / (2 * Math.tan(fov / 2)), VP = M.chain(M.persp(fov, asp, .5, 20), M.t(.095, 0, -dist), M.rx(el), M.ry(-TURN), M.t(0, -Y, 0));
    const cam = [sin(TURN) * cos(el) * dist, Y + sin(el) * dist, cos(TURN) * cos(el) * dist];
    const parts = [...pose.out, ['head', M.chain(M.t(...pose.neck), M.rz(-st.x * .45), M.rx(st.z * .4), M.ry(st.spin), M.rz(-.05), M.ry(st.yaw), M.rx(st.pitch), M.s(.88, .88, .88))]];
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LESS); gl.disable(gl.BLEND);
    if (hq) { gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.viewport(0, 0, SM, SM); gl.clear(gl.DEPTH_BUFFER_BIT); gl.useProgram(depth.p); gl.uniformMatrix4fv(depth.u.uLight, false, LIGHTM); gl.uniform1f(depth.u.uScale, model.scale);
      for (const [n, m] of parts) { gl.uniformMatrix4fv(depth.u.uM, false, m); P[n].draw(); }
      size.bind(); }
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const spot = (i, y, r, a) => { const p = pose.at(i, y), h = max(0, p[1]); return [p[0] - h * .10, p[2] - h * .10, r + h * .20, a / (1 + h * 2.2)]; };
    gl.disable(gl.DEPTH_TEST); gl.useProgram(floor.p); gl.bindVertexArray(nov); gl.uniformMatrix4fv(floor.u.uVP, false, VP); gl.uniform3fv(floor.u.cGlow, pal.glow); gl.uniform1f(floor.u.uA, pal.sh);
    gl.uniform4fv(floor.u['uB[0]'], [...spot(10, -.06, .075, 1.2), ...spot(9, -.2, .07, .9), ...spot(0, 0, .12, 1.1), ...spot(12, -.2, .07, .8), ...spot(13, -.05, .08, .8)]); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.useProgram(main.p); const U = main.u;
    for (const k of ['cKey', 'cFill', 'cRim', 'cSky', 'cGround']) gl.uniform3fv(U[k], pal[k]);
    gl.uniform3fv(U.uCam, cam); gl.uniform3fv(U.uKey, KEY); gl.uniform3fv(U.uFill, FILL); gl.uniform3fv(U.uRimA, RIMA); gl.uniform3fv(U.uRimB, RIMB); gl.uniformMatrix4fv(U.uVP, false, VP); gl.uniform1f(U.uScale, model.scale); gl.uniform1f(U.uGold, st.gold); gl.uniform1f(U.uShut, min(1, st.shut * 3));
    if (hq) { gl.uniformMatrix4fv(U.uLight, false, LIGHTM); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(U.uShadow, 0);
      gl.uniform4fv(U['uBoneA[0]'], BONES.flatMap(([i, a, , r]) => [...M.apply(parts[i][1], 0, a, 0), r])); gl.uniform3fv(U['uBoneB[0]'], BONES.flatMap(([i, , b]) => [...M.apply(parts[i][1], 0, b, 0)])); }
    parts.forEach(([n, m], i) => { gl.uniformMatrix4fv(U.uM, false, m); if (hq) gl.uniform1i(U.uSkip, SKIP[i]); gl.uniform3fv(U.uSeam, SEAM[n] || [9, 9, 9]); gl.uniform4fv(U['uDot[0]'], DOTS[n] || NONE); P[n].draw(); });
    gl.bindVertexArray(null); size.show();
  }
  // nothing is drawn unless something changed; once it is still, one last frame at full sharpness
  let last = 0, on = false, dead = false, crisp = false;
  const moving = () => !st.rested || st.seen !== st.toYaw || abs(st.yaw - st.aim) + abs(st.pitch - st.toPitch) > .0008 || abs(st.gold - st.goldT) > .004 || st.shut > 0;
  function loop(now) {
    if (!st.vis || dead) { on = false; return; } requestAnimationFrame(loop);
    if (!st.dirty && !moving()) { last = now; if (!crisp && size.q < 1 && now - st.still > 300 && size.ready(now)) { crisp = true; frame(.001, true); size.done(now); } return; }
    if (!size.ready(now)) return; const dt = clamp((now - last) / 1000, .001, .06); last = st.still = now; st.dirty = crisp = false; frame(dt); size.done(now);
  }
  let sy = scrollY;
  if (hq && !reduced.matches) addEventListener('scroll', () => { const y = scrollY, d = y - sy; sy = y; if (!st.vis || abs(d) > innerHeight) return; st.shake += d; st.rested = false; }, { passive: true });
  const wake = () => { st.dirty = true; if (!on && st.vis && !dead) { on = true; last = performance.now(); requestAnimationFrame(loop); } };
  new IntersectionObserver(e => { st.vis = e[e.length - 1].isIntersecting; wake(); }, { rootMargin: '80px' }).observe(canvas);
  new ResizeObserver(wake).observe(canvas); new MutationObserver(wake).observe(document.documentElement, { attributeFilter: ['data-theme'] });
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); dead = true; });
  // where is the pointer, seen from the robot's face?
  const look = e => { if (!st.vis) return; const r = canvas.getBoundingClientRect(), h = r.height, dx = (e.clientX - r.left - r.width / 2 - stage.clientWidth * .10) / h, dy = (e.clientY - r.top - h * .24) / h;
    st.toYaw = clamp(TURN + Math.atan2(dx, .55), -.55, 1.45); st.toPitch = clamp(Math.atan2(dy, .9), -.42, .50); };
  addEventListener('pointermove', look, { passive: true }); addEventListener('pointerdown', look, { passive: true });
  // grabbing: a short press is a push, a sideways drag is a spin
  const tap = stage.querySelector('.tap'); let grab = null, dragged = false;
  if (tap) {
    const go = () => { clearTimeout(back); back = 0; st.home = false; st.rested = false; wake(); };
    tap.addEventListener('pointerdown', e => { if (dead || e.button || grab) return; dragged = false; grab = { id: e.pointerId, x: e.clientX, x0: e.clientX, t: performance.now(), v: 0 }; });
    addEventListener('pointermove', e => { if (!grab || e.pointerId !== grab.id || dead) return; const now = performance.now();
      if (!st.held) { if (abs(e.clientX - grab.x0) < 7) return; st.held = dragged = true; st.vs = 0; grab.x = e.clientX; grab.t = now; try { tap.setPointerCapture(e.pointerId); } catch {} go(); return; }
      const k = 900 / (canvas.clientHeight || 900) / 125, d = (e.clientX - grab.x) * k, h = max(.004, (now - grab.t) / 1000); st.spin += d; grab.v += (d / h - grab.v) * min(1, h * 22); st.vs = clamp(grab.v, -20, 20); grab.x = e.clientX; grab.t = now; go(); }, { passive: true });
    const drop = e => { if (!grab || e.pointerId !== grab.id) return; if (st.held) { st.held = false; if (performance.now() - grab.t > 90 || reduced.matches) st.vs = 0; go(); } grab = null; };
    for (const t of ['pointerup', 'pointercancel']) addEventListener(t, drop);
    tap.addEventListener('click', e => { if (dragged) { dragged = false; e.stopImmediatePropagation(); } }, true);
    tap.addEventListener('keydown', e => { const s = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (!s || dead) return; e.preventDefault(); if (reduced.matches) st.spin += s * .4; else st.vs = clamp(st.vs + s * 3, -20, 20); go(); });
  }
  frame(.001);                                       // compile everything now, not in the middle of a scroll
  return {
    // side: 1 pushes it to the right of the screen, -1 to the left
    push(side) { const k = reduced.matches ? .5 : 2.0, r = side * k, f = (Math.random() - .5) * k * .5; st.vx += r * cos(TURN) + f * sin(TURN); st.vz += -r * sin(TURN) + f * cos(TURN);
      const l = hypot(st.vx, st.vz) / 2.3; if (l > 1) { st.vx /= l; st.vz /= l; } st.rested = false; st.shut = 1; wake(); },
    gold(v) { st.goldT = v ? 1 : 0; }, st, size, frame };
}
