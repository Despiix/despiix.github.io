// Tiny WebGL2 layer shared by the head and the humanoid. No dependencies.
export const M = {
  id: () => new Float32Array([1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]),
  mul(a, b) { const o = new Float32Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++)
      o[c*4+r] = a[r]*b[c*4] + a[4+r]*b[c*4+1] + a[8+r]*b[c*4+2] + a[12+r]*b[c*4+3];
    return o; },
  t: (x, y, z) => new Float32Array([1,0,0,0, 0,1,0,0, 0,0,1,0, x,y,z,1]),
  s: (x, y = x, z = x) => new Float32Array([x,0,0,0, 0,y,0,0, 0,0,z,0, 0,0,0,1]),
  rx(a) { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([1,0,0,0, 0,c,s,0, 0,-s,c,0, 0,0,0,1]); },
  ry(a) { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([c,0,-s,0, 0,1,0,0, s,0,c,0, 0,0,0,1]); },
  rz(a) { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([c,s,0,0, -s,c,0,0, 0,0,1,0, 0,0,0,1]); },
  chain: (...m) => m.reduce(M.mul),
  persp(fov, asp, n, f) { const t = 1 / Math.tan(fov / 2);
    return new Float32Array([t/asp,0,0,0, 0,t,0,0, 0,0,(f+n)/(n-f),-1, 0,0,2*f*n/(n-f),0]); },
  apply: (m, x, y, z) => [m[0]*x+m[4]*y+m[8]*z+m[12], m[1]*x+m[5]*y+m[9]*z+m[13], m[2]*x+m[6]*y+m[10]*z+m[14]],
};
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const mix = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
export const damp = (a, b, k, dt) => mix(a, b, 1 - Math.exp(-k * dt));

export const reduced = matchMedia('(prefers-reduced-motion: reduce)');

// Palettes come straight from the site's own colour variables, in linear light.
const lin = h => [1, 3, 5].map(i => Math.pow(parseInt(h.slice(i, i + 2), 16) / 255, 2.2));
export const PAL = {
  dark:  { porc: lin('#f3dccd'), metal: lin('#3a2430'), glow: lin('#ff7a3c'), key: lin('#ffd2b0'), fill: lin('#8b2d98'), rim: lin('#c23bd0'), sky: lin('#4a1a58'), ground: lin('#7a3c22'), amb: 0.34, keyI: 1.55, fillI: 0.95, rimI: 2.3 },
  light: { porc: lin('#fff1e8'), metal: lin('#4a2f2a'), glow: lin('#ff6a35'), key: lin('#fff4ea'), fill: lin('#f0ae93'), rim: lin('#ffb394'), sky: lin('#fbe3d8'), ground: lin('#dd7a58'), amb: 0.62, keyI: 1.45, fillI: 0.7, rimI: 1.0 },
};
export const palette = () => document.documentElement.getAttribute('data-theme') === 'dark' ? PAL.dark : PAL.light;

export function program(gl, vs, fs) {
  const p = gl.createProgram();
  for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const o = gl.createShader(t); gl.shaderSource(o, '#version 300 es\nprecision highp float;\n' + s); gl.compileShader(o);
    if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(o));
    gl.attachShader(p, o);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p));
  const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(p, i).name; u[a] = gl.getUniformLocation(p, a); }
  return { p, u };
}

export async function loadModel(gl, url) {
  const r = await fetch(url); if (!r.ok) throw Error(url + ' ' + r.status);
  let ab = await r.arrayBuffer();
  const sig = new Uint8Array(ab, 0, 2);            // models ship gzipped
  if (sig[0] === 0x1f && sig[1] === 0x8b) ab = await new Response(new Blob([ab]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const hl = new DataView(ab).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(ab, 4, hl))), base = 4 + hl;
  const nv = head.parts.reduce((s, p) => s + p.nv, 0), vb = gl.createBuffer(), ib = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, new Uint8Array(ab, base, nv * 12), gl.STATIC_DRAW);
  const parts = {};
  for (const p of head.parts) {
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vb);
    const o = p.v * 12;
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.SHORT, true, 12, o);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.UNSIGNED_BYTE, false, 12, o + 6);
    gl.enableVertexAttribArray(2); head.n10 ? gl.vertexAttribPointer(2, 4, gl.INT_2_10_10_10_REV, true, 12, o + 8) : gl.vertexAttribPointer(2, 3, gl.BYTE, true, 12, o + 8);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
    parts[p.name] = { ...p, vao, draw() { gl.bindVertexArray(vao); gl.drawElements(gl.TRIANGLES, p.ni, gl.UNSIGNED_SHORT, p.i * 2); } };
  }
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint8Array(ab, base + nv * 12), gl.STATIC_DRAW);
  gl.bindVertexArray(null);
  return { scale: head.scale, parts };
}

export const VERT = `
layout(location=0) in vec3 aP; layout(location=1) in vec2 aX; layout(location=2) in vec3 aN;
uniform mat4 uM, uVP; uniform float uScale;
out vec3 vW, vN, vO; out float vAO, vK;
void main(){ vO = aP * uScale; vec4 w = uM * vec4(vO, 1.); vW = w.xyz; vN = mat3(uM) * aN; vAO = aX.x / 255.; vK = aX.y; gl_Position = uVP * w; }`;

// Studio lighting: warm key, plum fill, strong rim, plus two soft boxes seen in the glaze.
export const LIGHT = `
uniform vec3 uCam, cPorc, cMetal, cGlow, cKey, cFill, cRim, cSky, cGround; uniform vec4 uI; // amb,key,fill,rim
float ggx(float nh, float r){ float a = r*r, d = nh*nh*(a*a-1.)+1.; return a*a/(3.1416*d*d); }
vec3 env(vec3 r){ vec3 c = mix(cGround, cSky, smoothstep(-.6,.7,r.y)) * uI.x;
  float b1 = smoothstep(.50,.62,r.x)*smoothstep(.99,.86,r.x)*smoothstep(-.35,.1,r.y)*smoothstep(.85,.5,r.y)*step(0.,r.z+.4);
  float b2 = smoothstep(-.70,-.78,r.x)*smoothstep(-.6,.0,r.y)*smoothstep(.9,.5,r.y);
  return c + cKey*b1*1.6*uI.y + cRim*b2*.9*uI.w; }
vec3 shade(vec3 P, vec3 N, vec3 alb, float rough, float metal, float ao){
  vec3 V = normalize(uCam-P), R = reflect(-V,N); float nv = max(dot(N,V),0.001);
  vec3 F0 = mix(vec3(.045), alb, metal), F = F0 + (1.-F0)*pow(1.-nv,5.)*(1.-rough*.6);
  vec3 L1 = normalize(vec3(.62,.62,.72)), L2 = normalize(vec3(-.85,-.05,.45)), L3 = normalize(vec3(-.55,.5,-.75)), L4 = normalize(vec3(.8,.1,-.7));
  vec3 dif = vec3(0.), sp = vec3(0.);
  float w1 = max(dot(N,L1)*.88+.12,0.), w2 = max(dot(N,L2)*.7+.3,0.);
  dif += cKey*uI.y*w1*w1*mix(ao,1.,.25) + cFill*uI.z*w2*ao + mix(cGround,cSky,N.y*.5+.5)*uI.x*ao;
  sp += cKey*uI.y*ggx(max(dot(N,normalize(L1+V)),0.),rough)*max(dot(N,L1),0.)*.25;
  float r = pow(1.-nv,2.6);
  vec3 rim = cRim*uI.w*r*(max(dot(N,L3),0.)*1.2+.05) + cKey*uI.y*r*max(dot(N,L4),0.)*1.4;
  return alb*(1.-metal)*dif*.62 + F*(sp*4. + env(R)*mix(1.6,.7,rough)*ao) + rim*mix(.55,1.,ao); }
vec3 tone(vec3 c){ c = c*(2.51*c+.03)/(c*(2.43*c+.59)+.14); return pow(clamp(c,0.,1.), vec3(1./2.2)); }`;

export function setLights(gl, u, cam, pal = palette()) {
  gl.uniform3fv(u.uCam, cam);
  for (const [k, v] of [['cPorc','porc'],['cMetal','metal'],['cGlow','glow'],['cKey','key'],['cFill','fill'],['cRim','rim'],['cSky','sky'],['cGround','ground']]) if (u[k]) gl.uniform3fv(u[k], pal[v]);
  gl.uniform4f(u.uI, pal.amb, pal.keyI, pal.fillI, pal.rimI);
}

// Is WebGL being emulated on the CPU? Then it competes with scrolling itself.
export const software = (() => {
  try { const g = document.createElement('canvas').getContext('webgl2'); if (!g) return false;
    const e = g.getExtension('WEBGL_debug_renderer_info'), r = String(g.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : g.RENDERER)); g.getExtension('WEBGL_lose_context')?.loseContext();
    return /swiftshader|llvmpipe|softpipe|software|basic render/i.test(r); } catch { return false; }
})();
if (software) document.documentElement.classList.add('lite');
export const modelUrl = name => new URL(`../models/${name}${software ? '-lite' : ''}.bin`, import.meta.url).href;

export function context(canvas) {
  return canvas.getContext('webgl2', { antialias: false, alpha: true, premultipliedAlpha: true, powerPreference: 'low-power' });
}

// If the graphics driver resets, the drawing is gone for good. Put in a fresh
// canvas and start again, more modestly, at most twice.
export const losses = { n: 0 };
export function reviving(canvas, init, ready) {
  return init(canvas).then(api => { ready(api);
    canvas.addEventListener('webglcontextlost', () => { if (losses.n++ > 3) return; setTimeout(() => { const c = canvas.cloneNode(); c.style.display = ''; canvas.replaceWith(c); reviving(c, init, ready).catch(() => {}); }, 1500); }, { once: true }); });
}

// resolves once the reader has stopped scrolling: the moment for heavy work
export const calm = async () => { do await new Promise(r => setTimeout(r, 120)); while (performance.now() - scrolledAt < 450); };
let scrolledAt = -1e9; addEventListener('scroll', () => { scrolledAt = performance.now(); }, { passive: true });

// Scrolling always comes first. Before each frame we ask whether the GPU has
// finished the previous ones; if it is behind we skip, rest, and draw smaller.
export function pacer(canvas, gl, maxDpr = 1.75, softDpr = .75) {
  let q = 1, slow = 0, rest = 0, asked = 0, missed = 0, cw = 0, ch = 0; const queue = [];
  const measure = () => { cw = canvas.clientWidth; ch = canvas.clientHeight; }; measure(); new ResizeObserver(measure).observe(canvas);
  // Pictures are drawn off screen and copied over. A smaller picture uses a corner of the same
  // memory: resizing a canvas in the middle of an animation can upset graphics drivers.
  let W = 0, H = 0, vw = 0, vh = 0, A = null, B, ca, da, tx;
  function room(w, h) {
    if (W === w && H === h) return; W = canvas.width = w; H = canvas.height = h; if (software) return;
    if (A) { gl.deleteRenderbuffer(ca); gl.deleteRenderbuffer(da); gl.deleteTexture(tx); } else { A = gl.createFramebuffer(); B = gl.createFramebuffer(); }
    const n = Math.min(4, gl.getParameter(gl.MAX_SAMPLES)); ca = gl.createRenderbuffer(); da = gl.createRenderbuffer(); tx = gl.createTexture();
    gl.bindFramebuffer(gl.FRAMEBUFFER, A);
    gl.bindRenderbuffer(gl.RENDERBUFFER, ca); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, gl.RGBA8, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, ca);
    gl.bindRenderbuffer(gl.RENDERBUFFER, da); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, gl.DEPTH_COMPONENT24, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, da);
    gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, tx); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h); gl.bindTexture(gl.TEXTURE_2D, null); gl.activeTexture(gl.TEXTURE0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, B); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tx, 0);
  }
  return {
    drawn: 0, get q() { return q; }, get h() { return vh; },
    fit(full) { const d = software ? softDpr : Math.min(devicePixelRatio || 1, maxDpr), k = software || full ? 1 : q;
      room(Math.max(1, Math.round(cw * d)), Math.max(1, Math.round(ch * d))); vw = Math.max(1, Math.round(W * k)); vh = Math.max(1, Math.round(H * k)); this.bind(); return W / H; },
    bind() { gl.bindFramebuffer(gl.FRAMEBUFFER, A); gl.viewport(0, 0, vw, vh); },
    show() { if (!A) return; const C = gl.COLOR_BUFFER_BIT;
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, A); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, B); gl.blitFramebuffer(0, 0, vw, vh, 0, 0, vw, vh, C, gl.NEAREST); gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT]);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, B); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null); gl.blitFramebuffer(0, 0, vw, vh, 0, 0, W, H, C, vw === W ? gl.NEAREST : gl.LINEAR); gl.bindFramebuffer(gl.FRAMEBUFFER, null); },
    ready(now) {
      while (queue.length && gl.getSyncParameter(queue[0].f, gl.SYNC_STATUS) === gl.SIGNALED) {
        const { f, t } = queue.shift(), cost = now - t; gl.deleteSync(f);
        if (cost > 40) { rest = Math.max(rest, now + Math.min(cost, 250)); slow++; } else slow = Math.max(0, slow - .25);
        if (slow > 8 && q > .45) { q *= .75; slow = 0; }
      }
      // steady motion matters more than sharpness: if frames keep getting skipped, draw smaller ones
      const late = queue.length > 1 || now < rest; missed += late; if (++asked >= 30) { if (missed > 4 && q > .5) q = Math.max(.5, q * .84); asked = missed = 0; }
      if (late) return false;
      if (software && now - (this.at || 0) < (now - scrolledAt < 180 ? 140 : 48)) return false;
      this.at = now; return true;
    },
    done(now) { this.drawn++; queue.push({ f: gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0), t: now }); gl.flush(); },
  };
}
