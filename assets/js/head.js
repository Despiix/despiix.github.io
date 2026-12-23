// The big robot head: floats behind the page, looks at the pointer, comes apart
// as you scroll and puts itself back together at the end.
import { M, VERT, LIGHT, program, loadModel, setLights, palette, modelUrl, context, pacer, clamp, mix, smooth, damp, reduced } from './gl.js';

const FRAG = LIGHT + `
in vec3 vW, vN, vO; in float vAO, vK; out vec4 o;
uniform float uKind, uTime, uOpen, uBlink, uGold, uHappy; uniform vec2 uGaze;
float blob(vec2 p, vec2 r){ float k = length(p/r); return (k-1.)*min(r.x,r.y); }
float arc(vec2 p, float r, float w){ return max(abs(length(p)-r)-w, -p.y - r*.10); }     // an upward curve
void main(){
  vec3 N = normalize(vN), c;
  float pulse = .80 + .20*sin(uTime*1.3 + vO.y*3.);
  vec3 porc = mix(cPorc, vec3(.95,.55,.16), uGold);
  if(uKind < .5){                                   // shell plates
    float depth = clamp(vK/255.,0.,1.);
    vec3 alb = mix(porc, cMetal*1.4, smoothstep(.2,.8,depth));
    c = shade(vW, N, alb, mix(.26,.5,depth), uGold*.75, vAO);
    c += cGlow * smoothstep(.15,.9,depth) * pulse * .55;
  } else if(uKind < 1.5){                           // ears, neck, antenna, pilot
    c = shade(vW, N, vK < .5 ? porc : cMetal*1.5, vK < .5 ? .28 : .34, vK < .5 ? uGold*.75 : .6, vAO);
    c += cGlow * step(1.5, vK) * 1.1 * pulse;
  } else {                                          // glass visor with a face on it
    c = shade(vW, N, cMetal*.22, .13, .25, 1.) * .85;
    vec2 p = vO.xy - uGaze; float m = abs(p.x), px = fwidth(p.x)*1.2 + .004;
    vec2 e = vec2(m-.285, p.y-.045);
    float open_ = blob(e, vec2(.092, mix(.132, .012, uBlink)));
    float smile = arc(e + vec2(0.,.035), .092, .024);
    float eye = mix(open_, smile, uHappy);
    float mouth = arc(vec2(p.x, -(p.y+.135)), mix(.060,.085,uHappy), .015);
    float face = smoothstep(px,-px,eye) + smoothstep(px,-px,mouth)*.85;
    float halo = exp(-max(eye,0.)*13.)*.20 + exp(-max(mouth,0.)*20.)*.07;
    float shine = smoothstep(px,-px, blob(e - vec2(.030*sign(p.x), .050), vec2(.022,.026)))*(1.-uHappy)*(1.-uBlink);
    float cheek = exp(-pow(length(vec2(m-.47,(p.y+.115)*1.5))*8.,2.));
    float front = step(0., vO.z)*smoothstep(.0,.3,N.z);
    vec3 lamp = mix(cGlow, vec3(1.,.80,.60), .42);
    c += front*(lamp*(face*1.5 + halo) + mix(cGlow,cRim,.45)*cheek*.42 + vec3(1.)*shine*.6);
  }
  o = vec4(tone(c), 1.);
}`;
const PV = `layout(location=0) in vec4 aS; uniform mat4 uVP; uniform float uTime, uPx, uScroll; out float vA;
void main(){ vec3 p = aS.xyz; float t = uTime*.05;
  p += .35*vec3(sin(t*3.+aS.w*40.), sin(t*2.+aS.w*70.), cos(t*2.6+aS.w*55.)); p.y = mod(p.y + uScroll*2. + t + 4., 8.) - 4.;
  gl_Position = uVP*vec4(p,1.); vA = .25+.75*abs(sin(uTime*(.3+aS.w)+aS.w*90.)); gl_PointSize = uPx*(1.+3.*fract(aS.w*13.7))/gl_Position.w; }`;
const PF = `in float vA; uniform vec3 cGlow, cRim; uniform float uAlpha; out vec4 o;
void main(){ float d = length(gl_PointCoord-.5); float a = smoothstep(.5,.0,d); a *= a*vA*uAlpha; o = vec4(mix(pow(cGlow,vec3(.45)),vec3(1.),.35)*a, a*.4); }`;

export async function initHead(canvas) {
  const gl = context(canvas); if (!gl) throw Error('no webgl2');
  const main = program(gl, VERT, FRAG), dust = program(gl, PV, PF);
  const model = await loadModel(gl, modelUrl('head'));
  const plates = Object.values(model.parts).filter(p => p.c).map((p, i) => {
    const [x, y, z] = p.c, l = (Math.hypot(x, y, z) || 1), h = Math.sin(i * 91.7) * .5 + .5, h2 = Math.sin(i * 47.3 + 2) * .5 + .5;
    const side = Math.abs(x) < .05 ? (i % 2 ? 1 : -1) : Math.sign(x);
    return { ...p, dir: [x / l, y / l, z / l], h, h2,
      // resting place while scattered: spread to the page margins, clear of the text
      far: [side * (1.0 + .12 * h), (i / 16 * 2 - 1) * 1.05, -1.2 - 2.4 * h2] };
  });
  const { visor, body, antenna, pilot } = model.parts;
  const DN = 260, D = new Float32Array(DN * 4); for (let i = 0; i < DN * 4; i++) D[i] = (Math.sin(i * 12.9898) * 43758.5453 % 1 + 1) % 1;
  for (let i = 0; i < DN; i++) { D[i*4] = D[i*4]*10-5; D[i*4+1] = D[i*4+1]*8-4; D[i*4+2] = D[i*4+2]*6-4; }
  const dv = gl.createVertexArray(); gl.bindVertexArray(dv); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, D, gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0); gl.bindVertexArray(null);

  const size = pacer(canvas, gl), FOV = .5, CAM = [0, 0, 9];
  const st = { px: 0, py: 0, yaw: 0, pitch: 0, open: 1.2, scatter: 0, burst: 0, target: null, t: 0, scroll: 0, gold: 0, goldT: 0, x: 0, y: 0, s: 1, spin: 0, ex: 0, ey: 0, happy: 0, hover: false, wob: 0, wobV: 0, lastYaw: 0, blink: 0 };
  addEventListener('pointermove', e => { st.px = e.clientX / innerWidth * 2 - 1; st.py = e.clientY / innerHeight * 2 - 1; }, { passive: true });
  // phones have no pointer, so let the gaze wander
  const touch = matchMedia('(hover: none)').matches;

  // small screens have no margins, so the plates hug the very edge
  const side = q => (q.far[0] > 0 ? .98 / q.far[0] : 1.02);
  // On phones and tablets the head stands in the gap above the text, whatever its size.
  const eyebrow = document.querySelector('.hero-eyebrow'), hello = document.querySelector('.footer-hello'); let gaps = [400, 300], ticks = 0, end = 1;
  function measure() { end = document.documentElement.scrollHeight - innerHeight; gaps = [eyebrow.getBoundingClientRect().top + scrollY, hello.getBoundingClientRect().top + scrollY - end]; }
  function stand(top, bottom, W, half) {              // the model spans 1.48 above to 1.72 below its centre
    const u = innerHeight / 2 / half, s = Math.max(.001, Math.min(.95, W * .74, (bottom - top) / u / 3.2)); // no gap, no robot
    return [half - top / u - 1.48 * s, s];
  }
  function layout() {
    const vh = innerHeight, y = scrollY;
    const out = smooth(.25, 1.0, y / vh), back = smooth(end - vh * .62, end - vh * .05, y);
    return { hero: 1 - out, back, scatter: out * (1 - back), y };
  }
  function frame(dt) {
    if (reduced.matches || ticks++ % 30 === 0) measure();                          // reading layout is slow, so not every frame
    const L = layout(), pal = palette(), asp = size.fit(), wide = innerWidth > 860, roomy = innerWidth > 1240;
    const half = Math.tan(FOV / 2) * 9, W = half * asp;
    st.t += dt; st.scatter = damp(st.scatter, L.scatter, 5, dt);
    st.burst = Math.max(0, st.burst - dt * .42); st.gold = damp(st.gold, st.goldT, 2, dt);
    const b = smooth(0, .35, st.burst) * smooth(0, .12, 1.0001 - st.burst + .0);
    st.open = damp(st.open, b, 4.5, dt);
    // where the whole head sits
    const [my, ms] = stand(12, gaps[0] - 14, W, half), [ny, ns] = stand(76, gaps[1] - 12, W, half);
    const hx = wide ? W * .44 : 0, hy = wide ? .02 : my, hs = wide ? Math.min(1.20, W * .33) : ms;
    const fx = wide ? W * .36 : 0, fy = wide ? .18 : ny, fs = wide ? 1.0 : ns;
    const k = L.back;
    st.x = damp(st.x || hx, mix(hx, fx, k), 6, dt); st.y = damp(st.y, mix(hy, fy, k), 6, dt); st.s = damp(st.s, mix(hs, fs, k), 6, dt);
    const gx = touch ? Math.sin(st.t * .5) * .6 : st.px - st.x / W, gy = touch ? Math.sin(st.t * .37) * .3 : st.py + st.y / half;
    st.yaw = damp(st.yaw, clamp(gx * .42, -.55, .55) - (wide ? .10 : 0), 3, dt); st.pitch = damp(st.pitch, clamp(gy * .24, -.28, .28), 3, dt);
    st.ex = damp(st.ex, clamp(gx * .13, -.13, .13), 9, dt); st.ey = damp(st.ey, clamp(-gy * .10, -.09, .09), 9, dt);
    st.happy = damp(st.happy, st.hover || st.burst > 0 || st.goldT || L.back > .8 ? 1 : 0, 10, dt);
    // the antenna is a loose spring that lags behind the head
    const turn = st.yaw + st.spin; st.wobV += (-st.wob * 90 - st.wobV * 5 - (turn - st.lastYaw) * 60) * Math.min(dt, .03); st.wob = clamp(st.wob + st.wobV * Math.min(dt, .03), -.7, .7); st.lastYaw = turn;
    st.spin = damp(st.spin, 0, 1.6, dt);
    const t = st.t, sc = st.scatter, op = st.open;
    canvas.style.opacity = mix(1, roomy ? .62 : .34, sc).toFixed(3);

    const VP = M.mul(M.persp(FOV, asp, .5, 40), M.t(-CAM[0], -CAM[1], -CAM[2]));
    const root = M.chain(M.t(st.x, st.y + Math.sin(t * .7) * .045, 0), M.ry(st.yaw + st.spin + Math.sin(t * .31) * .05), M.rx(st.pitch + Math.sin(t * .47) * .025), M.rz(-st.yaw * .16 + Math.sin(t * .6) * .025), M.s(st.s));
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.disable(gl.CULL_FACE);
    const { p, u } = main; gl.useProgram(p); setLights(gl, u, CAM, pal);
    gl.uniformMatrix4fv(u.uVP, false, VP); gl.uniform1f(u.uScale, model.scale); gl.uniform1f(u.uTime, t); gl.uniform1f(u.uOpen, Math.max(op, sc)); gl.uniform1f(u.uGold, st.gold); gl.uniform1f(u.uHappy, st.happy); gl.uniform2f(u.uGaze, st.ex, st.ey);
    const set = (kind, m) => { gl.uniform1f(u.uKind, kind); gl.uniformMatrix4fv(u.uM, false, m); };
    const breathe = .004 + .004 * Math.sin(t * .9);
    for (const q of plates) {
      q.kick = damp(q.kick || 0, 0, .9, dt); q.near = damp(q.near || 0, q === st.near ? 1 : 0, 9, dt); const sp = q.kick * q.kick * 14;
      const e = op * (.40 + .20 * q.h) + breathe * (.6 + q.h), [cx, cy, cz] = q.c;
      const w = op * .5 + sc * 0, wob = Math.sin(t * 1.1 + q.h * 9) * .03 * op;
      const local = M.chain(M.t(cx + q.dir[0] * e, cy + q.dir[1] * e + wob, cz + q.dir[2] * e), M.ry(w * (q.h - .5) + sp * op), M.rx(w * (q.h2 - .5)), M.t(-cx, -cy, -cz));
      let m = M.mul(root, local);
      if (sc > .001) {                              // blend each plate toward its own slow orbit
        const s = smooth(q.h * .35, .65 + q.h * .35, sc), par = ((L.y / innerHeight) * (.10 + .14 * q.h2));
        const fy = ((q.far[1] + par + Math.sin(t * .2 + q.h * 20) * .05 + 1.3) % 2.6 + 2.6) % 2.6 - 1.3, dz = q.far[2], g = 1 - dz / 9;
        const f = M.chain(M.t(q.far[0] * W * g * (roomy ? 1 : side(q)), fy * half * g, dz), M.ry(t * (.10 + .1 * q.h) + q.h * 6), M.rx(t * (.07 + .1 * q.h2) + q.h2 * 6), M.s(st.s * .8), M.t(-cx, -cy, -cz));
        const from = M.apply(m, cx, cy, cz), to = M.apply(f, cx, cy, cz); to[0] -= Math.sign(q.far[0]) * .16 * q.near; // leans in when pointed at
        const r = M.chain(root, M.ry(s * (t * (.10 + .1 * q.h) + q.h * 6) % 6.283 + sp), M.rx(s * (t * (.07 + .1 * q.h2) + q.h2 * 6) % 6.283), M.s(mix(1, .8, s) * (1 + .16 * q.near)), M.t(-cx, -cy, -cz));
        const now = M.apply(r, cx, cy, cz);
        for (let i = 0; i < 3; i++) r[12 + i] += mix(from[i], to[i], s) - now[i];
        m = r;
      }
      { const [ax, ay, az] = M.apply(m, cx, cy, cz), u = innerHeight / 2 / Math.tan(FOV / 2) / (9 - az); q.at = [innerWidth / 2 + ax * u, innerHeight / 2 - ay * u, sc > .5 ? st.s * .52 * u + 16 : st.s * .34 * u]; }
      set(0, m); q.draw();
    }
    const ca = 1 - smooth(.0, .5, sc);               // everything that is not a plate shrinks away while scrolling
    if (ca > .01) {
      const bl = (t % 4.7) < .13 || ((t + 1.9) % 11.3) < .12 ? 1 : 0; st.blink = damp(st.blink, bl, 34, dt); gl.uniform1f(u.uBlink, st.blink);
      const all = M.mul(root, M.s(ca)), bob = Math.sin(t * 5) * .03 * op;
      set(1, all); body.draw();
      set(1, M.chain(all, M.t(0, .985 + op * .62, -.02), M.rz(st.wob), M.rx(Math.sin(t * 1.4) * .05))); antenna.draw();
      set(2, M.chain(all, M.t(0, -op * .30, op * .22), M.t(0, -.45, .85), M.rx(op * 1.25), M.t(0, .45, -.85))); visor.draw();
      if (op > .015 || sc > .01) { set(1, M.chain(all, M.t(0, -.10 + bob, .05), M.ry(st.ex * 3 + Math.sin(t * 2.2) * .22 * op), M.rz(Math.sin(t * 5) * .07 * op), M.s(1.25))); pilot.draw(); }
    }
    gl.useProgram(dust.p); gl.bindVertexArray(dv); gl.depthMask(false);
    gl.uniformMatrix4fv(dust.u.uVP, false, VP); gl.uniform1f(dust.u.uTime, t); gl.uniform1f(dust.u.uScroll, L.y / innerHeight * .5);
    gl.uniform1f(dust.u.uPx, size.h * .017); gl.uniform3fv(dust.u.cGlow, pal.glow); gl.uniform1f(dust.u.uAlpha, .8);
    gl.drawArrays(gl.POINTS, 0, DN); gl.depthMask(true); gl.bindVertexArray(null); size.show();
  }
  let last = 0, dead = false;
  function loop(now) {
    if (dead) return; requestAnimationFrame(loop);
    if (!size.ready(now)) return;
    const dt = clamp((now - last) / 1000, .001, .1); last = now; frame(dt); size.done(now);
  }
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); dead = true; canvas.style.display = 'none'; });
  // with reduced motion the head is a still sculpture: one big step settles every
  // spring at once, and the clock always reads the same moment
  let asked = false;
  const still = () => { if (asked) return; asked = true; requestAnimationFrame(() => { asked = false; st.t = -9; st.burst = 0; frame(10); }); };
  if (reduced.matches) { still(); addEventListener('resize', still); addEventListener('scroll', still, { passive: true }); new MutationObserver(still).observe(document.documentElement, { attributeFilter: ['data-theme'] }); }
  else requestAnimationFrame(loop);
  return {
    hover(v) { st.hover = v; },
    burst() { st.burst = 1; },
    // The loose plate at this screen point, if any: one drifting at the page's edge,
    // or one of those hanging in the air while the head is popped open.
    piece(x, y) {
      if (st.scatter < .5 && !(st.burst > 0 && st.open > .4)) return null; let best = null, d = 1;
      for (const q of plates) { if (!q.at) continue; const k = Math.hypot(x - q.at[0], y - q.at[1]) / q.at[2]; if (k < d) { d = k; best = q; } } return best;
    },
    near(q) { st.near = q; },
    kick(q) { q.kick = 1; },
    spin() { st.spin = -6.283; },
    gold(v) { st.goldT = v ? 1 : 0; if (reduced.matches) still(); },
    hit(x, y) {                                     // is this screen point on the face?
      if (st.scatter > .3) return false; const h = innerHeight, half = Math.tan(FOV / 2) * 9, u = h / 2 / half;
      const cx = innerWidth / 2 + st.x * u, cy = h / 2 - st.y * u, r = st.s * u; return ((x - cx) / (r * 1.05)) ** 2 + ((y - cy) / (r * .95)) ** 2 < 1;
    }, frame, st, size,
  };
}
