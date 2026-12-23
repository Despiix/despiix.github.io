// A project page opens inside its own world. Scroll and you fly past it; at the
// end of the page the next world is waiting.
import { clamp, smooth, damp, reduced } from './gl.js';
import { initWorld } from './worlds.js';
import { portal } from './portal.js';
import { hanzi } from './type.js';
const root = document.documentElement, kind = root.dataset.world, deep = location.pathname.includes('/hidden-rhythm') ? '../' : '';
const TOUR = [['sun', 'solar-flare-prediction.html', 'Solar Flare Prediction', '太阳耀斑预测'], ['beam', 'mantid.html', 'Mantid', 'Mantid'], ['scan', 'mantid-imaging.html', 'Mantid Imaging', 'Mantid Imaging'], ['sound', 'dfan-acoustic-testing.html', 'DFAN Acoustic Testing', 'DFAN 声学测试'], ['glyph', 'personal.html', 'Outside of Work', '工作之外']];
const next = TOUR[(TOUR.findIndex(t => t[0] === kind) + 1) % TOUR.length];

const door = document.createElement('div'); door.className = 'next-world'; door.innerHTML = `<div class="wrap"><a href="${deep}${next[1]}"><span class="nw-label"></span><span class="nw-title"></span></a></div>`;
document.querySelector('footer').before(door);
const label = () => { const zh = root.lang.startsWith('zh'); door.querySelector('.nw-label').textContent = zh ? '下一个项目' : 'Next project'; door.querySelector('.nw-title').textContent = next[zh ? 3 : 2]; }; label();
new MutationObserver(label).observe(root, { attributeFilter: ['lang'] }); hanzi();

const host = Object.assign(document.createElement('div'), { id: 'void' }), canvas = document.createElement('canvas'); host.append(canvas); document.body.prepend(host);
let arrived = null; try { arrived = JSON.parse(sessionStorage.getItem('portal')); sessionStorage.removeItem('portal'); } catch {} if (arrived?.kind !== kind) arrived = null;
let world = null, vh = innerHeight, top = 1e9, last = 0, p = scrollY / vh, t0 = 0, waiting = true; const gate = portal(host, () => world);
const measure = () => { vh = innerHeight; top = door.getBoundingClientRect().top + scrollY; }; measure(); new ResizeObserver(measure).observe(document.body); addEventListener('resize', measure);
const bar = () => root.classList.toggle('on-space', scrollY < vh * .82); bar(); addEventListener('scroll', bar, { passive: true });

function pose(now) {
  const u = arrived || reduced.matches ? 1 : clamp((now - t0) / 1500, 0, 1), come = Math.pow(1 - u, 3), items = [], y = p * vh;
  if (p < 1) items.push({ kind, z: reduced.matches ? 0 : -come * .8 + Math.pow(clamp(p, 0, 1), 1.6), a: smooth(0, .5, u) * (1 - smooth(.7, .98, p)) });
  const r = clamp((y + vh - top) / (door.offsetHeight || vh), 0, 1); if (r > 0) items.push({ kind: next[0], z: reduced.matches ? -.02 : -.02 - (1 - r) * .55, a: smooth(.02, .5, r) });
  world.items = items; world.travel = (arrived?.travel || 0) + p * 15; return items.length;
}
function tick(now) {
  requestAnimationFrame(tick); const dt = clamp((now - last) / 1000, .001, .05); last = now; if (!world) return;
  if (gate.busy) { gate.step(now, world); world.tick(now); return; }
  const to = scrollY / vh; p = damp(p, to, 12, dt); if (Math.abs(p - to) < 4e-4) p = to;
  if (pose(now)) { world.tick(now); if (waiting && world.size.drawn) { waiting = false; canvas.classList.add('on'); } }
}
initWorld(canvas, [kind]).then(w => {
  world = w; t0 = performance.now(); if (arrived) { w.st.t = arrived.t; w.st.mx = arrived.mx; w.st.my = arrived.my; w.st.last = arrived.travel; }
  w.add(next[0]).catch(() => {}).then(() => reduced.matches && draw());
  const draw = () => { p = scrollY / vh; if (pose(0)) w.still(); canvas.classList.add('on'); };
  if (reduced.matches) { draw(); addEventListener('scroll', draw, { passive: true }); addEventListener('resize', draw); } else requestAnimationFrame(tick);
  // touch the world and it answers
  document.querySelector('header').addEventListener('click', e => { if (!e.target.closest('a,button,input') && !getSelection().toString()) w.act(); });
}).catch(() => { host.remove(); root.classList.add('no-gl'); });
