// Chinese headings are set in a bold sans. The whole font is huge, so only the
// characters on the page are asked for, and only when the page is in Chinese.
const root = document.documentElement; let had = '';
export function hanzi() {
  const go = () => setTimeout(() => {
    if (!root.lang.startsWith('zh')) return;
    const set = [...new Set([...document.querySelectorAll('h1,h2,.nw-title,.p-title')].map(e => e.textContent).join(''))].filter(c => c > '\u2e7f').sort().join('');
    if (!set || set === had) return; had = set;
    const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'https://fonts.googleapis.com/css2?family=Noto+Sans+SC:wght@400;700&display=swap&text=' + encodeURIComponent(set); document.head.append(l);
  }, 60);
  go(); new MutationObserver(go).observe(root, { attributeFilter: ['lang'] });
}
