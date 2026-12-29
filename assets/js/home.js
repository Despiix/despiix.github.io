import { hanzi } from './type.js';
import { initHead } from './head.js';
import { initHumanoid } from './humanoid.js';
import { smooth, reduced, calm, reviving } from './gl.js';
import { portal } from './portal.js';
const $ = id => document.getElementById(id), root = document.documentElement;
const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch {} } };
let lang = 'en', head = null, bot = null;

/* ---------- strings used from script ---------- */
const T = {
  en: { more: 'Show earlier roles', less: 'Show fewer roles', found: n => `Easter eggs found: ${n} of 7`, unit: n => `Easter egg found! ${n} of 7.`, all: 'All seven found. Gold plating unlocked!', gold: 'Gold plating',
    hints: ['Poke the little robot that follows you around', 'See who is driving the big robot', 'Scroll down and catch one of the robot pieces floating at the edges of the page', 'Push the humanoid until it has had enough', 'Ping the radio telescopes', 'Type “robot”, or tap my name five times', 'Someone is hiding at the bottom of this page'],
    poke: ['Beep.', 'Hello, human.', 'I live here.', 'Boop received.', 'Scroll on, I’ll follow.'],
    nudge: ['Whoa!', 'Careful, I’m balancing.', 'I saw that.', 'Seriously?', 'OK, you win. I nearly fell!'], dizzy: 'Everything is spinning…', peek: 'You found me!',
    poster: { filaments: 'One Sun, Many Answers · MSc Machine Learning Project', bsc: 'BSc Dissertation & ESA Internship', ip: 'Industrial Placement', smallsat: 'SmallSat Conference' } },
  zh: { more: '显示更早的经历', less: '收起更早的经历', found: n => `已找到彩蛋：${n} / 7`, unit: n => `找到一个彩蛋！${n} / 7`, all: '七个全部找到，解锁镀金外壳！', gold: '镀金外壳',
    hints: ['戳一戳一直跟着你的小机器人', '看看谁在驾驶大机器人', '往下滚动，抓住飘在页面边缘的一块机器人碎片', '一直推人形机器人，直到它受不了', '向射电望远镜发个信号', '输入 “robot”，或连点我的名字五次', '有个小家伙躲在页面最底部'],
    poke: ['哔。', '你好，人类。', '我住在这里。', '收到。', '继续往下看，我跟着你。'],
    nudge: ['哇！', '小心，我在保持平衡。', '我看见了。', '认真的吗？', '好吧，你赢了，差点摔倒！'], dizzy: '天旋地转……', peek: '被你发现了！',
    poster: { filaments: 'One Sun, Many Answers · 硕士机器学习课程项目', bsc: '本科毕业论文与ESA实习', ip: '行业实习', smallsat: 'SmallSat 会议' } },
};
const t = () => T[lang];

/* ---------- language and theme ---------- */
const english = {};
function setLang(l, save = true) {
  document.querySelectorAll('[data-i18n]').forEach(el => { const k = el.dataset.i18n; if (!(k in english)) english[k] = el.innerHTML; const s = l === 'zh' ? zhDict[k] : english[k]; if (s !== undefined) el.innerHTML = s; });
  lang = l; root.lang = l === 'zh' ? 'zh-CN' : 'en'; $('langToggle').textContent = l === 'zh' ? 'EN' : '中文';
  if (save) store.set('site-lang', l);
  expLabel(); drawUnits(); landings();
}
$('langToggle').onclick = () => setLang(lang === 'zh' ? 'en' : 'zh');
function setTheme(v) { root.setAttribute('data-theme', v); $('themeToggle').textContent = v === 'dark' ? '☀️' : '🌙'; store.set('site-theme', v); }
$('themeToggle').onclick = () => setTheme(root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark');

/* ---------- experience toggle ---------- */
function expLabel() { $('expToggleLabel').textContent = $('exp-more').classList.contains('open') ? t().less : t().more; }
$('expToggleBtn').onclick = e => { const o = $('exp-more').classList.toggle('open'); $('exp-more').inert = !o; e.currentTarget.classList.toggle('open', o); e.currentTarget.setAttribute('aria-expanded', o); expLabel(); };
$('exp-more').addEventListener('transitionend', () => landings());

/* ---------- posters ---------- */
let opener = null;
function closePoster() { if (!opener) return; $('posterModal').classList.remove('open'); $('posterModal').inert = true; document.body.style.overflow = ''; opener.focus({ preventScroll: true }); opener = null; }
document.querySelectorAll('.poster-tile').forEach(b => b.onclick = () => { opener = b; const s = t().poster[b.dataset.key]; $('posterModalImg').src = b.dataset.full; $('posterModalImg').alt = s; $('posterModalTitle').textContent = s; $('posterModal').inert = false; $('posterModal').classList.add('open'); document.body.style.overflow = 'hidden'; $('posterClose').focus(); });
$('posterClose').onclick = closePoster; $('posterModal').onclick = e => { if (e.target === $('posterModal')) closePoster(); };
addEventListener('keydown', e => e.key === 'Escape' && closePoster());

/* ---------- sky follows the scroll ---------- */
let queued = false;
function onScroll() { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; const h = innerHeight, y = scrollY, end = root.scrollHeight - h;
  const bar = smooth(.15, .7, y / h).toFixed(2), sky = Math.max(1 - smooth(.15, .95, y / h), smooth(end - h * .8, end - h * .1, y)).toFixed(2);
  // set on the two elements that need them, so the rest of the page is left alone
  if (bar !== onScroll.bar) $('top').style.setProperty('--bar', onScroll.bar = bar); if (sky !== onScroll.sky) $('sky').style.opacity = onScroll.sky = sky; place(); }); }
addEventListener('scroll', onScroll, { passive: true });

/* ---------- the little robot that hops between headings ---------- */
const little = $('botMascot'), bubble = Object.assign(document.createElement('div'), { className: 'bot-bubble' }); document.body.append(bubble);
let spots = [], at = -1, warp = null;
function landings() {
  spots = [...document.querySelectorAll('.bot-landing')].map(el => { const range = document.createRange(); range.selectNodeContents(el); const r = [...range.getClientRects()].filter(q => q.width).pop() || el.getBoundingClientRect(), w = little.offsetWidth;
    const fits = r.right + w + 16 < root.clientWidth; // no room beside the heading: stand on top of it
    return { x: fits ? r.right + scrollX + 10 : r.right + scrollX - w - 6, y: fits ? r.bottom + scrollY - little.offsetHeight - r.height * .14 : r.top + scrollY - little.offsetHeight + r.height * .14 }; });
  at = -1; place();
}
function place() {
  if (!spots.length) return; const line = scrollY + innerHeight * .72; let i = -1; spots.forEach((s, k) => { if (s.y < line) i = k; });
  if (i === at) return; const first = at === -1; at = i; warp?.cancel();
  if (i < 0) { little.style.opacity = 0; little.style.pointerEvents = 'none'; return; }
  const s = spots[i], go = () => { little.style.left = s.x + 'px'; little.style.top = s.y + 'px'; little.style.opacity = 1; little.style.pointerEvents = ''; };
  if (reduced.matches || first) return go();
  warp = little.animate([{ transform: 'none', opacity: getComputedStyle(little).opacity }, { transform: 'scale(0) rotate(280deg)', opacity: 0 }], { duration: 260, easing: 'ease-in' });
  warp.onfinish = () => { go(); warp = little.animate([{ transform: 'translateY(-60px) scale(.4)', opacity: 0 }, { transform: 'none', opacity: 1, offset: .55 }, { transform: 'scale(1.2,.78)', offset: .7 }, { transform: 'scale(.94,1.08)', offset: .85 }, { transform: 'none' }], { duration: 620, easing: 'ease-out' }); };
}
let pokes = 0, bt;
little.onclick = () => {
  bubble.textContent = t().poke[pokes++ % 5]; bubble.style.left = Math.min(parseFloat(little.style.left) + little.offsetWidth * .8, root.clientWidth - bubble.offsetWidth - 10) + 'px'; bubble.style.top = parseFloat(little.style.top) - bubble.offsetHeight - 8 + 'px';
  bubble.classList.add('on'); clearTimeout(bt); bt = setTimeout(() => bubble.classList.remove('on'), 1800);
  if (!reduced.matches) little.animate([{ transform: 'scale(1.2,.75)' }, { transform: 'translateY(-38px) rotate(180deg)', offset: .5 }, { transform: 'rotate(360deg) scale(1.2,.75)', offset: .85 }, { transform: 'rotate(360deg)' }], { duration: 640, easing: 'ease-out' });
  find(0);
};
addEventListener('pointermove', e => document.querySelectorAll('.bot-eyes').forEach(g => { const r = g.getBoundingClientRect(); if (!r.width) return; const dx = e.clientX - r.left - r.width / 2, dy = e.clientY - r.top - r.height / 2, l = Math.hypot(dx, dy) || 1, k = Math.min(2.6, l / 40); g.style.transform = `translate(${dx / l * k}px,${dy / l * k}px)`; }), { passive: true });

/* ---------- seven easter eggs ---------- */
let found = new Set((store.get('units') || '').split('').filter(c => c >= '0' && c <= '6').map(Number));
function drawUnits() {
  $('unitsLabel').textContent = t().found(found.size); $('goldToggle').textContent = t().gold; $('goldToggle').hidden = found.size < 7;
  $('unitsDots').innerHTML = t().hints.map((_, i) => `<i class="${found.has(i) ? 'on' : ''}"></i>`).join('');
  $('unitsList').replaceChildren(...t().hints.map((h, i) => { const li = document.createElement('li'); li.textContent = h + (found.has(i) ? ' ✓' : ''); li.className = found.has(i) ? 'on' : ''; return li; }));
}
let tt; const toast = s => { $('toast').textContent = s; $('toast').classList.add('on'); clearTimeout(tt); tt = setTimeout(() => $('toast').classList.remove('on'), 3200); };
function find(i) { if (found.has(i)) return; found.add(i); store.set('units', [...found].join('')); drawUnits(); if (found.size === 7) { toast(t().all); gold(true); setTimeout(parade, 500); } else toast(t().unit(found.size)); }
function gold(v) { store.set('gold', v ? 1 : ''); $('goldToggle').setAttribute('aria-pressed', v); head?.gold(v); bot?.gold(v); }
$('goldToggle').onclick = () => gold($('goldToggle').getAttribute('aria-pressed') !== 'true');
$('unitsToggle').onclick = e => { const p = $('unitsPanel'); p.hidden = !p.hidden; e.currentTarget.setAttribute('aria-expanded', !p.hidden); if (!p.hidden) p.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); landings(); };

// 1: the head
const plain = e => !e.target.closest('a,button,canvas,.poster-modal,.units-panel');
const pieceAt = e => head && plain(e) ? head.piece(e.clientX, e.clientY) : null;
addEventListener('click', e => { if (head && plain(e) && !pieceAt(e) && head.hit(e.clientX, e.clientY) && !getSelection().toString()) { head.burst(); find(1); } });
addEventListener('pointermove', e => { const q = e.pointerType === 'touch' ? null : pieceAt(e), on = !!(head && plain(e) && head.hit(e.clientX, e.clientY)); document.body.classList.toggle('on-head', on || !!q); head?.hover(on); head?.near(q); }, { passive: true });
// 2: a loose plate
const say = (x, ms = 2200) => { const b = $('botSpeech'); if (!b) return toast(x); b.textContent = x; b.classList.add('on'); clearTimeout(say.t); say.t = setTimeout(() => b.classList.remove('on'), ms); };
// a mouse catches it on the way down, so grabbing or dragging works too; a finger has to tap, or every scroll would count
const grab = e => { const q = pieceAt(e); if (q) { head.kick(q); find(2); } };
addEventListener('pointerdown', e => { if (e.pointerType === 'mouse' && e.button === 0) { grab.done = pieceAt(e); grab(e); } });
addEventListener('click', e => { if (e.pointerType !== 'mouse' || !grab.done) grab(e); });
// 3: nudging, and the move buttons
let nudges = 0, nt;
$('botTap').addEventListener('click', e => { const r = $('botTap').getBoundingClientRect(); clearTimeout(nt); nt = setTimeout(() => nudges = 0, 5000); say(t().nudge[Math.min(nudges, 4)]); bot?.push(e.clientX && e.clientX > r.left + r.width / 2 ? -1 : 1); if (++nudges >= 5) { nudges = 0; find(3); } });
// 4: radio telescopes in the photo
$('heroPhoto').onclick = () => { if (!reduced.matches) for (let i = 0; i < 4; i++) setTimeout(() => { const r = document.createElement('i'); $('heroPhoto').append(r); r.onanimationend = () => r.remove(); }, i * 260); find(4); };
// 5: the magic word
const svg = little.innerHTML;
function parade() { head?.spin(); if (reduced.matches) return; const p = $('parade'); if (p.childElementCount) return;
  for (let i = 0; i < 9; i++) { const d = document.createElement('div'), w = 40 + (i * 37 % 30); d.style.cssText = `width:${w}px;height:${w * 1.27}px;animation-delay:${i * .42}s`; d.innerHTML = svg; d.firstElementChild.style.animationDelay = -i * .17 + 's'; d.onanimationend = e => { if (e.target === d) d.remove(); }; p.append(d); } }
let typed = '', taps = 0, tp; addEventListener('keydown', e => { if (e.key.length !== 1 || e.ctrlKey || e.metaKey) return; typed = (typed + e.key.toLowerCase()).slice(-5); if (typed === 'robot') { parade(); find(5); } });
$('heroName').addEventListener('click', () => { clearTimeout(tp); tp = setTimeout(() => taps = 0, 1500); if (++taps === 5) { taps = 0; parade(); find(5); } });
// 6: the one behind the footer
$('peeker').innerHTML = svg; $('peeker').onclick = e => { e.currentTarget.classList.add('out'); toast(t().peek); if (!found.has(6)) setTimeout(() => find(6), 900); };

/* ---------- go ---------- */
const saved = store.get('site-lang'); setTheme(root.getAttribute('data-theme') === 'dark' ? 'dark' : 'light');
hanzi(); setLang(saved === 'zh' || (!saved && (navigator.language || '').toLowerCase().startsWith('zh')) ? 'zh' : 'en', false);
onScroll(); addEventListener('load', landings); document.fonts?.ready.then(landings); let rs; addEventListener('resize', () => { clearTimeout(rs); rs = setTimeout(landings, 120); });
const golden = store.get('gold') === '1' && found.size === 7; $('goldToggle').setAttribute('aria-pressed', golden);
// the humanoid gets ready in a quiet moment, never in the middle of a scroll
const plated = () => $('goldToggle').getAttribute('aria-pressed') === 'true';
const startBot = () => reviving($('humanoid'), initHumanoid, b => { bot = b; b.gold(plated()); $('humanoid').addEventListener('dizzy', () => say(t().dizzy, 2800)); }).catch(() => document.querySelector('.around-bot').remove());
const ready = reviving($('headCanvas'), initHead, m => { head = m; m.gold($('goldToggle').getAttribute('aria-pressed') === 'true'); }).catch(() => $('headCanvas').remove());
ready.then(() => window.requestIdleCallback ? requestIdleCallback(startBot, { timeout: 1200 }) : setTimeout(startBot, 300));

/* ---------- project tiles open into their worlds ---------- */
let world = null; const gate = portal($('void'), () => world);
new IntersectionObserver(async (e, io) => {
  if (!e.some(x => x.isIntersecting) || reduced.matches) return; io.disconnect();
  try {
    await calm(); const w = await (await import('./worlds.js')).initWorld($('space'), []); world = w;
    for (const k of ['sun', 'beam', 'scan', 'sound', 'glyph']) { await calm(); if (gate.busy) return; await w.add(k); await calm(); if (gate.busy) return; w.rehearse(k); }
  } catch { $('void').remove(); }
}, { rootMargin: '200px' }).observe($('projects'));
gate.onstart = () => requestAnimationFrame(function fly(now) { if (!gate.busy) return; gate.step(now, world); world.tick(now); requestAnimationFrame(fly); });

console.log('%c[•‿•]  Hello, fellow developer. There are seven easter eggs on this page. Try typing "robot".', 'color:#e8935f;font:16px monospace');
window.__site = { get head() { return head; }, get bot() { return bot; } };
