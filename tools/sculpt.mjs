// Sculpts the big robot head, the humanoid, the satellite and the scan points from signed distance fields and
// bakes them to assets/models/*.bin (gzipped).
// Run both at once:  node tools/sculpt.mjs head & node tools/sculpt.mjs humanoid & wait
// Add "lite" after either name for the light version that slow machines get.
// The head and satellite are original designs; the humanoid is modelled
// on photos of the Booster T2. No dependencies.
import { writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
const only = process.argv[2], lite = process.argv[3] === 'lite', Q = lite ? 2 : 1;

/* ---------- vector + SDF helpers ---------- */
const { abs, max, min, sqrt, hypot, sin, cos, exp } = Math;
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
const smin = (a, b, k) => { const h = max(k - abs(a - b), 0) / k; return min(a, b) - h * h * k * 0.25; };
const smax = (a, b, k) => -smin(-a, -b, k);
const ell = (x, y, z, cx, cy, cz, rx, ry, rz) => {
  x -= cx; y -= cy; z -= cz;
  const k0 = hypot(x / rx, y / ry, z / rz), k1 = hypot(x / (rx * rx), y / (ry * ry), z / (rz * rz));
  return k1 < 1e-9 ? -min(rx, ry, rz) : k0 * (k0 - 1) / k1;
};
const cap = (x, y, z, a, b, r1, r2 = r1) => {
  const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], px = x - a[0], py = y - a[1], pz = z - a[2];
  const h = clamp((px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz), 0, 1);
  return hypot(px - bx * h, py - by * h, pz - bz * h) - (r1 + (r2 - r1) * h);
};
const box = (x, y, z, cx, cy, cz, hx, hy, hz, r) => {
  const qx = abs(x - cx) - hx + r, qy = abs(y - cy) - hy + r, qz = abs(z - cz) - hz + r;
  return hypot(max(qx, 0), max(qy, 0), max(qz, 0)) + min(max(qx, qy, qz), 0) - r;
};
// cylinder along an axis ('x' | 'y' | 'z') with rounded edge
const cyl = (x, y, z, cx, cy, cz, ax, r, h, e = 0.01) => {
  x -= cx; y -= cy; z -= cz;
  const rad = ax === 'x' ? hypot(y, z) : ax === 'y' ? hypot(x, z) : hypot(x, y);
  const len = abs(ax === 'x' ? x : ax === 'y' ? y : z);
  const a = rad - r + e, b = len - h + e;
  return min(max(a, b), 0) + hypot(max(a, 0), max(b, 0)) - e;
};

/* ---------- surface nets ---------- */
function mesh(f, lo, hi, h, { proj = 2, eps = 0.004, ao = null, mat = null } = {}) {
  const n = [0, 1, 2].map(i => Math.ceil((hi[i] - lo[i]) / h) + 1), [nx, ny, nz] = n;
  const g = new Float32Array(nx * ny * nz), id = (i, j, k) => i + nx * (j + ny * k);
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++)
    g[id(i, j, k)] = f(lo[0] + i * h, lo[1] + j * h, lo[2] + k * h);
  const vi = new Int32Array(g.length).fill(-1), P = [], I = [];
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let sx = 0, sy = 0, sz = 0, c = 0, mask = 0;
    const v = [];
    for (let q = 0; q < 8; q++) { v[q] = g[id(i + (q & 1), j + (q >> 1 & 1), k + (q >> 2))]; if (v[q] < 0) mask |= 1 << q; }
    if (mask === 0 || mask === 255) continue;
    for (let a = 0; a < 8; a++) for (let b = 0; b < 3; b++) {
      const c2 = a | 1 << b; if (c2 === a) continue;
      if ((v[a] < 0) === (v[c2] < 0)) continue;
      const t = v[a] / (v[a] - v[c2]);
      sx += (a & 1) + (b === 0 ? t : 0); sy += (a >> 1 & 1) + (b === 1 ? t : 0); sz += (a >> 2) + (b === 2 ? t : 0); c++;
    }
    vi[id(i, j, k)] = P.length / 3;
    P.push(lo[0] + (i + sx / c) * h, lo[1] + (j + sy / c) * h, lo[2] + (k + sz / c) * h);
  }
  const quad = (a, b, c, d, flip) => flip ? I.push(a, c, b, a, d, c) : I.push(a, b, c, a, c, d);
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const s = g[id(i, j, k)] < 0;
    if (s !== g[id(i + 1, j, k)] < 0) quad(vi[id(i, j - 1, k - 1)], vi[id(i, j, k - 1)], vi[id(i, j, k)], vi[id(i, j - 1, k)], !s);
    if (s !== g[id(i, j + 1, k)] < 0) quad(vi[id(i - 1, j, k - 1)], vi[id(i - 1, j, k)], vi[id(i, j, k)], vi[id(i, j, k - 1)], !s);
    if (s !== g[id(i, j, k + 1)] < 0) quad(vi[id(i - 1, j - 1, k)], vi[id(i, j - 1, k)], vi[id(i, j, k)], vi[id(i - 1, j, k)], !s);
  }
  const N = [], A = [], M = [];
  for (let v = 0; v < P.length; v += 3) {
    let x = P[v], y = P[v + 1], z = P[v + 2], a, b, c, l;
    for (let it = 0; it <= proj; it++) {
      a = f(x + eps, y, z) - f(x - eps, y, z); b = f(x, y + eps, z) - f(x, y - eps, z); c = f(x, y, z + eps) - f(x, y, z - eps);
      l = hypot(a, b, c) || 1; a /= l; b /= l; c /= l;
      if (it < proj) { const d = clamp(f(x, y, z), -h * .5, h * .5) * 0.8; x -= a * d; y -= b * d; z -= c * d; }
    }
    P[v] = x; P[v + 1] = y; P[v + 2] = z; N.push(a, b, c);
    // ambient occlusion: march along the normal and compare with the field
    let o = 0, w = 1; const fa = ao || f;
    for (let s = 1; s <= 5; s++) { const t = s * 0.035; o += w * max(0, t - fa(x + a * t, y + b * t, z + c * t)); w *= 0.75; }
    A.push(clamp(1 - o * 4.2, 0, 1)); M.push(mat ? mat(x, y, z) : 0);
  }
  return { P, N, A, M, I };
}

// Each material gets its own closed mesh, so the depth test draws a crisp line
// where porcelain meets metal instead of a jagged per-vertex blend.
function meshByMaterial(list, lo, hi, h, opt) {
  const all = (x, y, z) => { let d = 9; for (const [, g] of list) d = min(d, g(x, y, z)); return d; };
  const out = { P: [], N: [], A: [], M: [], I: [] };
  for (const k of new Set(list.map(l => l[0]))) {
    const own = list.filter(l => l[0] === k), f = (x, y, z) => { let d = 9; for (const [, g] of own) d = opt.weld ? smin(d, g(x, y, z), opt.weld) : min(d, g(x, y, z)); return d; };
    const m = mesh(f, lo, hi, h, { ...opt, ao: all, mat: () => k }), base = out.P.length / 3;
    // drop triangles buried inside other parts
    const deep = i => all(m.P[i * 3], m.P[i * 3 + 1], m.P[i * 3 + 2]) < -h * 1.6, map = new Map();
    for (let t = 0; t < m.I.length; t += 3) { const tri = [m.I[t], m.I[t + 1], m.I[t + 2]]; if (tri.every(deep)) continue;
      for (const i of tri) { if (!map.has(i)) { map.set(i, base + map.size); out.P.push(m.P[i*3], m.P[i*3+1], m.P[i*3+2]); out.N.push(m.N[i*3], m.N[i*3+1], m.N[i*3+2]); out.A.push(m.A[i]); out.M.push(k); } out.I.push(map.get(i)); } }
  }
  return out;
}

/* ---------- binary writer ---------- */
function write(file, parts, scale, n10) {
  if (lite) file = file.replace('.bin', '-lite.bin');
  let vc = 0, ic = 0;
  const head = { scale, n10, parts: parts.map(p => {
    const nv = p.m.P.length / 3; if (nv > 65535) throw Error(p.name + ' too big: ' + nv);
    const o = { name: p.name, v: vc, nv, i: ic, ni: p.m.I.length, ...p.meta }; vc += nv; ic += p.m.I.length; return o;
  }) };
  let js = JSON.stringify(head); while ((js.length + 4) % 4) js += ' ';
  const buf = Buffer.alloc(4 + js.length + vc * 12 + ic * 2);
  buf.writeUInt32LE(js.length, 0); buf.write(js, 4, 'latin1');
  let o = 4 + js.length;
  for (const { m } of parts) for (let v = 0; v < m.P.length / 3; v++, o += 12) {
    for (let c = 0; c < 3; c++) {
      buf.writeInt16LE(clamp(Math.round(m.P[v * 3 + c] / scale * 32767), -32767, 32767), o + c * 2);
      if (!n10) buf.writeInt8(Math.round(m.N[v * 3 + c] * 127), o + 8 + c);
    }
    if (n10) buf.writeInt32LE([0, 1, 2].reduce((b, c) => b | (Math.round(m.N[v * 3 + c] * 511) & 1023) << c * 10, 0), o + 8);   // finer normals, smoother reflections
    buf[o + 6] = Math.round(m.A[v] * 255); buf[o + 7] = m.M[v];
  }
  for (const { m } of parts) for (const i of m.I) { buf.writeUInt16LE(i, o); o += 2; }
  const gz = gzipSync(buf, { level: 9 });
  writeFileSync(new URL('../assets/models/' + file, import.meta.url), gz);
  console.log(file, (gz.length / 1024 | 0) + ' KB', vc + ' verts', ic / 3 + ' tris');
}

/* =====================================================================
   THE HEAD        +z is forward, +y is up, left/right symmetric
   A round, friendly helmet with a glass visor. The eyes are drawn on the glass.
   ===================================================================== */
const rbox = (x, y, hx, hy, r) => { const a = abs(x) - hx + r, b = abs(y) - hy + r; return hypot(max(a, 0), max(b, 0)) + min(max(a, b), 0) - r; };
const windowAt = (x, y) => rbox(x, y + 0.03, 0.71, 0.45, 0.40);                 // visor outline
const dome = (x, y, z) => smin(ell(x, y, z, 0, 0.13, -0.02, 0.99, 0.88, 0.90), ell(x, y, z, 0, -0.20, 0.02, 0.95, 0.64, 0.86), 0.30);
const helmet = (x, y, z) => {
  const d = dome(x, y, z); if (z < 0) return d;
  const w = (windowAt(x, y) - 0.055) / 0.055; return d - 0.030 * exp(-w * w);   // soft lip around the glass
};
const seeds = [
  ['crown', 0, 0.98, 0.05], ['brow', 0, 0.72, 0.62], ['chin', 0, -0.74, 0.58], ['back', 0, 0.10, -0.92],
  ['temple', 0.66, 0.62, 0.36], ['cheek', 0.86, -0.08, 0.40], ['jaw', 0.60, -0.66, 0.34], ['side', 0.96, 0.10, -0.24], ['backhigh', 0.52, 0.64, -0.52], ['backlow', 0.55, -0.56, -0.50],
];
const S = [];
for (const [n, x, y, z] of seeds) if (x) S.push([n + 'R', x, y, z], [n + 'L', -x, y, z]); else S.push([n, x, y, z]);
function plate(i, base) {
  const s = S[i];
  return (x, y, z) => {
    let d = base(x, y, z);
    if (d > 0.2) return d;
    const di = (x - s[1]) ** 2 + (y - s[2]) ** 2 + (z - s[3]) ** 2;
    for (let j = 0; j < S.length; j++) if (j !== i) {
      const t = S[j], dj = (x - t[1]) ** 2 + (y - t[2]) ** 2 + (z - t[3]) ** 2;
      d = smax(d, (di - dj) / (2 * hypot(s[1] - t[1], s[2] - t[2], s[3] - t[3])) + 0.0055, 0.030);
    }
    return d;
  };
}
const shell = (x, y, z) => {
  const f = helmet(x, y, z);
  let d = smax(f, -(f + 0.09), 0.03);
  if (z > 0.1) d = smax(d, -windowAt(x, y), 0.035);
  return smax(d, -cyl(x, y, z, 0, -0.8, -0.05, 'y', 0.40, 0.3, 0.02), 0.03);     // neck opening
};
const t0 = Date.now();
if (!only || only === 'head') {
const H = 0.0245 * (lite ? 1.6 : 1), head = [];
S.forEach((s, i) => {
  const lo = [0, 1, 2].map(k => max(s[k + 1] - 0.95, -1.12)), hi = [0, 1, 2].map(k => min(s[k + 1] + 0.95, 1.12));
  const m = mesh(plate(i, shell), lo, hi, H, { ao: helmet, eps: 0.009, mat: (x, y, z) => Math.round(clamp((-helmet(x, y, z) - 0.010) / 0.05, 0, 1) * 255) });
  let c = [0, 0, 0]; const n = m.P.length / 3;
  for (let v = 0; v < m.P.length; v++) c[v % 3] += m.P[v] / n;
  head.push({ name: s[0], m, meta: { c: c.map(v => +v.toFixed(3)) } });
});
const glass = (x, y, z) => smax(smax(abs(dome(x, y, z) + 0.050) - 0.022, windowAt(x, y) - 0.030, 0.02), 0.15 - z, 0.02);
head.push({ name: 'visor', m: mesh(glass, [-.9, -.62, .1], [.9, .6, 1.05], 0.026, /* thin glass needs the fine grid */ { ao: dome }), meta: {} });
head.push({ name: 'body', m: meshByMaterial([
  [0, (x, y, z) => cyl(abs(x), y, z, 1.00, -0.02, -0.04, 'x', 0.27, 0.075, 0.05)],            // ears
  [1, (x, y, z) => cyl(abs(x), y, z, 1.07, -0.02, -0.04, 'x', 0.185, 0.030, 0.02)],
  [2, (x, y, z) => smax(cyl(abs(x), y, z, 1.095, -0.02, -0.04, 'x', 0.120, 0.022, 0.01), -cyl(abs(x), y, z, 1.095, -0.02, -0.04, 'x', 0.080, 0.1, 0.01), 0.01)],
  [1, (x, y, z) => cyl(x, y, z, 0, -0.92, -0.05, 'y', 0.27, 0.24, 0.03)],                     // neck
  [0, (x, y, z) => smax(ell(x, y, z, 0, -1.42, -0.05, 0.74, 0.36, 0.52), -(y + 1.62), 0.06)], // shoulders
  [2, (x, y, z) => cyl(x, y, z, 0, -1.105, -0.05, 'y', 0.315, 0.022, 0.015)],
], [-1.2, -1.7, -.65], [1.2, .3, .55], 0.026 * Q, { proj: 2 }), meta: {} });
head.push({ name: 'antenna', m: meshByMaterial([
  [1, (x, y, z) => cyl(x, y, z, 0, 0.0, 0, 'y', 0.105, 0.035, 0.025)],
  [1, (x, y, z) => cap(x, y, z, [0, 0, 0], [0, 0.30, 0], 0.026, 0.020)],
  [2, (x, y, z) => hypot(x, y - 0.36, z) - 0.075],
], [-.13, -.06, -.13], [.13, .46, .13], 0.014, { proj: 2 }), meta: {} });
// the one actually doing the driving: the page's little robot, in 3D
head.push({ name: 'pilot', m: meshByMaterial([
  [0, (x, y, z) => box(x, y, z, 0, 0.17, 0, 0.27, 0.19, 0.19, 0.13)],
  [0, (x, y, z) => box(x, y, z, 0, -0.23, 0, 0.29, 0.165, 0.18, 0.11)],
  [1, (x, y, z) => cyl(x, y, z, 0, -0.04, 0, 'y', 0.09, 0.06, 0.02)],
  [1, (x, y, z) => ell(abs(x), y, z, 0.10, 0.18, 0.185, 0.036, 0.042, 0.022)],
  [2, (x, y, z) => ell(x, y, z, 0, -0.21, 0.180, 0.045, 0.045, 0.022)],
  [2, (x, y, z) => min(cap(x, y, z, [0, 0.33, 0], [0, 0.44, 0], 0.014), hypot(x, y - 0.46, z) - 0.036)],
  [1, (x, y, z) => cap(abs(x), y, z, [0.29, -0.17, 0], [0.37, -0.27, 0.07], 0.042)],
  [0, (x, y, z) => box(abs(x), y, z, 0.12, -0.42, 0.02, 0.07, 0.055, 0.09, 0.045)],
], [-.45, -.52, -.25], [.45, .52, .26], 0.0165 * Q, { proj: 2, eps: 0.003 }), meta: {} });
write('head.bin', head, 2);
}

/* =====================================================================
   THE HUMANOID    every part lives in its own joint frame, metres
   materials: 0 porcelain, 1 dark metal, 2 glowing accent
   ===================================================================== */
// proportions and shapes follow the Booster T2; y is down each limb
const body = {
  // 0 silver shell, 1 dark metal, 2 glow, 4 black visor, 5 grey shell
  pelvis: [[-.19, -.16, -.15], [.19, .15, .15], [
    [5, (x, y, z) => smax(smin(ell(x, y, z, 0, -.004, 0, .116, .108, .104), cyl(x, y, z, 0, .030, 0, 'y', .100, .034, .024), .03), -cyl(x, y, z, 0, .088, 0, 'y', .066, .030, .004), .006)],
    [5, (x, y, z) => cap(abs(x), y, z, [.062, -.050, 0], [.094, -.045, 0], .052)],
    [1, (x, y, z) => cap(x, y, z, [0, .03, 0], [0, .12, 0], .052)]]],
  torso: [[-.24, -.08, -.17], [.24, .48, .17], [
    [1, (x, y, z) => { let d = cap(x, y, z, [0, -.05, 0], [0, .09, 0], .048); for (const c of [-.034, -.006, .022, .050]) d = min(d, cyl(x, y, z, 0, c, 0, 'y', .061, .0105, .004)); return min(d, box(x, y, z, 0, .008, -.055, .030, .040, .018, .008)); }],
    [0, (x, y, z) => { const t = clamp((y - .075) / .24, 0, 1), k = .62 + .38 * t * (2 - t), q = k * (1 - .10 * clamp((y - .30) / .12, 0, 1));
      let d = box(x / q, y, z / (.80 + .20 * k), 0, .247, 0, .157, .178, .098, .078) * .78;
      d = smax(d, y + abs(x) * .16 - .425, .030);                                       // sloping shoulders
      d = smax(d, -cap(x, y, z, [0, .50, -.02], [0, .425, .03], .062), .010);            // neckline
      return smax(d, -(y - .095 + z * .10), .010); }],
    [1, (x, y, z) => { const k = .60 + .1 * clamp((y - .06) / .06, 0, 1); return box(x / k, y, z / .92, 0, .082, 0, .146, .024, .084, .022) * .8; }],
    [1, (x, y, z) => cyl(abs(x), y, z, .158, .345, 0, 'x', .043, .034, .010)],
    [5, (x, y, z) => smin(cap(x, y, z, [0, .36, -.006], [0, .485, .0], .036, .033), ell(x, y, z, 0, .398, -.006, .072, .020, .060), .05)]]],
  // the T2's peaked helmet, with the black face and pill eyes of the Booster portrait
  head: [[-.11, -.02, -.14], [.11, .27, .15], [
    [0, (x, y, z) => {
      let d = smin(ell(x, y, z, 0, .148, -.014, .083, .092, .108), ell(x, y, z, 0, .070, -.004, .068, .066, .078), .07);
      d = smin(d, ell(x, y, z, 0, .176, .060, .066, .017, .056), .040);                  // the peak over the visor
      const w = .064 - .020 * clamp((.13 - y) / .13, 0, 1);                              // the opening narrows toward the chin
      return smax(d, -box(x, y, z + (y - .09) * .16, 0, .085, .115, w, .078, .070, .026), .007); }],
    [4, (x, y, z) => ell(x, y, z, 0, .098, .002, .070, .088, .087)],
    [2, (x, y, z) => cap(abs(x), y, z, [.025, .082, .0815], [.025, .113, .0815], .0088)],
    [0, (x, y, z) => cyl(abs(x), y, z, .0815, .135, -.018, 'x', .0265, .0060, .002)],
    [1, (x, y, z) => cyl(abs(x), y, z, .0795, .135, -.018, 'x', .0290, .0060, .001)]]],
  upperarm: [[-.08, -.33, -.08], [.09, .08, .08], [
    [5, (x, y, z) => smin(ell(x, y, z, 0, .0, 0, .053, .060, .058), cap(x, y, z, [0, -.03, 0], [0, -.205, 0], .050, .041), .04)],
    [5, (x, y, z) => cyl(x, y, z, .047, .006, 0, 'x', .042, .012, .005)],
    [1, (x, y, z) => cap(x, y, z, [0, -.20, 0], [0, -.275, 0], .034)],
    [1, (x, y, z) => hypot(x, y + .275, z) - .036]]],
  forearm: [[-.07, -.31, -.07], [.07, .06, .07], [
    [5, (x, y, z) => smin(cap(x, y, z, [0, -.030, .002], [0, -.180, 0], .0425, .035), box(x, y, z, 0, -.012, .006, .030, .030, .030, .014), .02)],
    [5, (x, y, z) => cyl(x, y, z, 0, 0, 0, 'x', .0425, .044, .008)],
    [1, (x, y, z) => cyl(x, y, z, 0, 0, 0, 'x', .0445, .031, .002)],
    [1, (x, y, z) => cap(x, y, z, [0, 0, 0], [0, -.262, 0], .023)],
    [5, (x, y, z) => cyl(x, y, z, 0, -.222, 0, 'y', .0325, .017, .005)],
    [1, (x, y, z) => box(x, y, z, 0, -.252, 0, .017, .014, .027, .006)]]],
  hand: [[-.07, -.21, -.07], [.07, .03, .08], [
    [0, (x, y, z) => smin(box(x, y, z, 0, -.048, .001, .0155, .040, .036, .012), cap(x, y, z, [0, .0, 0], [0, -.02, 0], .021), .02)],
    [1, (x, y, z) => box(x, y, z, .0125, -.050, .001, .007, .030, .026, .005)],
    [0, (x, y, z) => { let d = 9; for (let i = 0; i < 4; i++) { const zz = -.0275 + i * .0185, l = [.030, .037, .039, .034][i]; d = min(d, cap(x, y, z, [0, -.088, zz], [-.004, -.086 - l, zz * 1.08], .0088, .0082)); }
      return min(d, cap(x, y, z, [0, -.032, .034], [-.012, -.066, .056], .0098, .0088)); }],
    [1, (x, y, z) => { let d = 9; for (let i = 0; i < 4; i++) { const zz = (-.0275 + i * .0185) * 1.08, l = [.030, .037, .039, .034][i]; d = min(d, cap(x, y, z, [-.004, -.090 - l, zz], [-.016, -.086 - l * 1.85, zz], .0080, .0064)); }
      return min(d, cap(x, y, z, [-.012, -.068, .056], [-.020, -.098, .057], .0086, .0068)); }]]],
  thigh: [[-.10, -.48, -.11], [.10, .09, .10], [
    [5, (x, y, z) => smin(cap(x, y, z / 1.08, [0, -.02, 0], [0, -.20, .004], .061, .057), cap(x, y, z, [0, -.18, .006], [0, -.350, .008], .056, .046), .05)],
    [5, (x, y, z) => cyl(abs(x), y, z, .040, .004, 0, 'x', .055, .024, .006)],
    [1, (x, y, z) => cyl(x, y, z, 0, -.40, 0, 'x', .036, .040, .006)],
    [1, (x, y, z) => cap(x, y, z, [0, -.33, 0], [0, -.40, 0], .032)],
    // the knee motor sits behind the joint, ringed like a lens
    [1, (x, y, z) => { const r = hypot(y + .400, z + .030), q = abs(x - .030); return smax(smax(r - .046, q - .030, .006), -max(abs(r - .030) - .003, .024 - (x - .030)), .002); }],
    [5, (x, y, z) => { const r = hypot(y + .400, z + .030); return max(abs(r - .0415) - .0035, abs(x - .0605) - .003); }]]],
  shin: [[-.08, -.46, -.10], [.08, .08, .10], [
    [5, (x, y, z) => smin(cap(x, y, z, [0, -.045, .014], [0, -.345, .004], .049, .0275), ell(x, y, z, 0, -.150, -.006, .049, .115, .056), .04)],
    [5, (x, y, z) => ell(x, y, z, 0, -.004, .016, .049, .068, .046)],
    [1, (x, y, z) => cap(x, y, z, [0, -.02, 0], [0, -.40, 0], .021)],
    [1, (x, y, z) => cyl(x, y, z, 0, -.40, 0, 'x', .022, .028, .006)]]],
  foot: [[-.07, -.10, -.11], [.07, .05, .20], [
    [5, (x, y, z) => { let d = smin(ell(x, y, z, 0, -.056, .066, .042 - .004 * clamp(z / .1, 0, 1), .032, .112), ell(x, y, z, 0, -.040, -.026, .038, .046, .050), .07);
      d = smin(d, cap(x, y, z, [0, -.030, -.004], [0, -.062, .090], .034, .018), .03); return smax(smax(d, -(y + .070), .006), -cap(x, y, z, [0, .02, -.004], [0, -.010, -.004], .026), .006); }],
    [1, (x, y, z) => smax(ell(x, y, z, 0, -.062, .040, .0445, .040, .140), abs(y + .0735) - .0055, .003)],
    [1, (x, y, z) => cap(x, y, z, [0, .01, -.004], [0, -.03, -.004], .024)]]],
};
if (!only || only === 'humanoid') {
const bot = Object.entries(body).map(([name, [lo, hi, list]]) => {
  const h = ({ hand: .0031, head: .0030, foot: .0040, torso: .0046, pelvis: .0048 }[name] || .0038) * Q;
  return { name, m: meshByMaterial(list, lo, hi, h, { eps: .0015, proj: 3, weld: .007 }), meta: {} };
});
write('humanoid.bin', bot, 0.6, true);
}

/* =====================================================================
   THE SATELLITE    an invented little observatory, panels along x
   ===================================================================== */
if (!only || only === 'satellite') {
const sat = [
  [0, (x, y, z) => box(x, y, z, 0, 0, 0, 0.30, 0.34, 0.30, 0.06)],
  [0, (x, y, z) => cyl(x, y, z, 0, 0.02, 0.48, 'z', 0.20, 0.30, 0.03)],                         // telescope
  [1, (x, y, z) => smax(cyl(x, y, z, 0, 0.02, 0.80, 'z', 0.225, 0.045, 0.015), -cyl(x, y, z, 0, 0.02, 0.85, 'z', 0.165, 0.09, 0.01), 0.01)],
  [2, (x, y, z) => cyl(x, y, z, 0, 0.02, 0.785, 'z', 0.15, 0.008, 0.004)],
  [1, (x, y, z) => cap(abs(x), y, z, [0.28, 0, 0], [0.62, 0, 0], 0.028)],
  [1, (x, y, z) => box(abs(x), y, z, 1.22, 0, 0, 0.60, 0.33, 0.026, 0.012)],
  [0, (x, y, z) => { const ax = abs(x); return min(box(ax, abs(y), z, 1.22, 0.335, 0, 0.62, 0.016, 0.030, 0.01), box(abs(ax - 1.22), y, z, 0.605, 0, 0, 0.016, 0.345, 0.030, 0.01), box(ax, y, z, 1.22, 0, 0, 0.60, 0.010, 0.030, 0.006), box(abs(ax - 1.22), y, z, 0.20, 0, 0, 0.010, 0.33, 0.030, 0.006)); }],
  [1, (x, y, z) => cap(x, y, z, [0, 0.30, -0.12], [0, 0.56, -0.20], 0.020)],
  [0, (x, y, z) => { const u = x, v = (y - 0.62) * 0.86 - (z + 0.22) * 0.5, w = (y - 0.62) * 0.5 + (z + 0.22) * 0.86; return smax(abs(ell(u, v, w, 0, 0, 0.20, 0.27, 0.27, 0.22)) - 0.016, w - 0.10, 0.015); }], // dish
  [2, (x, y, z) => hypot(abs(x) - 0.22, y + 0.36, z - 0.22) - 0.026],
];
write('satellite.bin', [{ name: 'satellite', m: meshByMaterial(sat, [-1.95, -.5, -.6], [1.95, 1.05, .95], 0.0225 * (lite ? 1.4 : 1), { proj: 2, eps: 0.003 }), meta: {} }], 2);
}
// the pilot as loose points, for the imaging world (needs head.bin)
if (!only || only === 'scan') {
  const { readFileSync, writeFileSync } = await import('node:fs'), { gunzipSync } = await import('node:zlib'), dir = new URL('../assets/models/', import.meta.url);
  const b = gunzipSync(readFileSync(new URL('head.bin', dir))), hl = b.readUInt32LE(0), head = JSON.parse(b.subarray(4, 4 + hl)), p = head.parts.find(q => q.name === 'pilot'), n = 13000, o = new Int16Array(n * 3);
  for (let i = 0; i < n; i++) { const v = 4 + hl + (p.v + Math.floor(Math.random() * p.nv)) * 12; for (let c = 0; c < 3; c++) o[i * 3 + c] = b.readInt16LE(v + c * 2) * head.scale; }
  writeFileSync(new URL('scan.bin', dir), Buffer.from(o.buffer)); console.log('scan.bin', n, 'points');
}
console.log(((Date.now() - t0) / 1000).toFixed(1) + 's');
