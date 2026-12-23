// Until the modules have arrived (a few seconds on a slow connection): a link to a view opens that view, and a press on a navigation
// button is kept. It only shows a section and sets the address; router.js then opens the view properly. Classic script, no imports.
(() => {
  const target = () => location.hash.slice(1).split('/')[0], nav = document.getElementById('nav'), menu = document.getElementById('menu-btn');
  const show = (t) => { const s = document.getElementById(`tab-${t || 'home'}`); if (!s?.matches('.tab')) return; for (const x of document.querySelectorAll('.tab')) x.classList.toggle('active', x === s); };
  const press = (e) => {
    if (!e.isTrusted) return; // router.js clicks the navigation itself when it starts
    if (e.target.closest('#menu-btn')) { menu.setAttribute('aria-expanded', String(nav.classList.toggle('open'))); return; }
    const x = e.target.closest('[data-goto], #nav [data-tab], a[href^="#"]'); if (!x) return;
    const to = x.getAttribute('href')?.slice(1) || x.dataset.goto || x.dataset.tab; if (!document.getElementById(`tab-${to.split('/')[0]}`)) return;
    e.preventDefault(); history.pushState(null, '', to === 'home' ? location.pathname + location.search : `#${to}`); nav.classList.remove('open'); menu.setAttribute('aria-expanded', 'false'); show(target()); scrollTo(0, 0);
  };
  if (target()) show(target());
  document.addEventListener('click', press);
  document.addEventListener('DOMContentLoaded', () => document.removeEventListener('click', press)); // the modules have run by now
})();
