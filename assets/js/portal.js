// Steps through a link into the world of a project. The world on this page flies
// to exactly where the next page starts, and a still of it is handed over so the
// new page opens without a cut.
import { clamp, smooth, reduced } from './gl.js';
const ease = u => 1 - Math.pow(1 - u, 3), TIME = 1250;
export const KIND = { 'solar-flare-prediction': 'sun', 'mantid': 'beam', 'mantid-imaging': 'scan', 'dfan-acoustic-testing': 'sound', 'hidden-rhythm': 'dots', 'personal': 'glyph' };
export const kindOf = a => { const m = /([\w-]+)(?:\/index)?\.html/.exec(a.getAttribute('href') || ''); return m && KIND[m[1]]; };

export function portal(host, getWorld) {
  let run = null;
  const api = {
    get busy() { return !!run; },
    // called every frame while travelling; owns the world until the page changes
    step(now, world) {
      const u = clamp((now - run.t0) / TIME, 0, 1), e = ease(u), same = run.from.find(i => i.kind === run.kind);
      world.items = run.from.filter(i => i !== same).map(i => ({ ...i, z: i.z + (1 - i.z) * u * u, a: i.a * (1 - smooth(0, .45, u)) }));
      world.items.push(same ? { ...same, z: same.z * (1 - e), a: same.a + (1 - same.a) * e, side: 1 } : { kind: run.kind, z: -(1 - e), a: smooth(.05, .45, u), side: 1 });
      world.travel = run.travel + 30 * (u * u * (3 - 2 * u));
      if (u === 1 && !run.gone && now - run.t0 > TIME + 60) { run.gone = true;
        try { sessionStorage.setItem('portal', JSON.stringify({ kind: run.kind, t: world.st.t, mx: world.st.mx, my: world.st.my, travel: world.travel, img: world.snapshot() })); } catch {}
        location.href = run.href; }
    },
    warm(a) { const k = kindOf(a), w = getWorld(); if (k && w) w.add(k).catch(() => {}); if (!a.dataset.warm) { a.dataset.warm = 1; const l = document.createElement('link'); l.rel = 'prefetch'; l.href = a.href; document.head.append(l); } },
  };
  async function go(a) {
    const world = getWorld(), kind = kindOf(a), r = a.matches('.proj-tile') ? a.getBoundingClientRect() : null; run = { t0: Infinity, kind, href: a.href, from: [], travel: 0 };
    const ok = await Promise.race([world.add(kind).then(() => true, () => false), new Promise(q => setTimeout(q, 1600))]);
    if (!ok) { run = null; location.href = a.href; return; }
    run.from = r ? [] : world.items.map(i => ({ ...i })); run.travel = world.travel; run.t0 = performance.now();
    host.classList.add('portal'); document.body.classList.add('leaving');
    api.onstart?.();
    if (r) host.animate([{ clipPath: `inset(${Math.max(0, r.top)}px ${Math.max(0, innerWidth - r.right)}px ${Math.max(0, innerHeight - r.bottom)}px ${Math.max(0, r.left)}px round 12px)`, opacity: 0 }, { opacity: 1, offset: .22 }, { clipPath: 'inset(0px 0px 0px 0px round 0px)', opacity: 1 }], { duration: 800, easing: 'cubic-bezier(.6,0,.15,1)', fill: 'both' });
  }
  addEventListener('click', e => {
    const a = e.target.closest?.('a[href]'); if (!a || !kindOf(a) || e.defaultPrevented || e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || a.target === '_blank') return;
    const w = getWorld(); if (!w || w.dead || reduced.matches) return; e.preventDefault(); if (!run) go(a);
  });
  for (const t of ['pointerover', 'focusin', 'touchstart']) addEventListener(t, e => { const a = e.target.closest?.('a[href]'); if (a && kindOf(a)) api.warm(a); }, { passive: true });
  // coming back with the back button restores this page as it was: undo the journey
  addEventListener('pageshow', e => { if (!e.persisted) return; run = null; host.classList.remove('portal'); document.body.classList.remove('leaving'); host.getAnimations().forEach(x => x.cancel()); });
  return api;
}
