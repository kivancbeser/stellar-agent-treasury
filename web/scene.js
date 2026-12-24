// The moving picture on the Overview page. A drawn example with fixed amounts: no network, no keys, no transaction.
// It moves only while it is on screen and not paused; with "reduce motion" it shows the end of each situation as a still picture.
const $ = (id) => document.getElementById(id), root = $('scene'), calm = matchMedia('(prefers-reduced-motion: reduce)');
const AT = { research: [92, 112], ops: [92, 318], safe: [300, 212], shop: [512, 96], bad: [512, 212], health: [512, 328] };
const live = new Set(); let run = 0, step = 0, paused = false, seen = false;

const moves = () => !paused && seen;
function anim(el, frames, ms, easing = 'cubic-bezier(.5,0,.2,1)') {
  if (calm.matches) return Promise.resolve();
  const a = el.animate(frames, { duration: ms, easing, fill: 'both' }); live.add(a); if (!moves()) a.pause();
  return a.finished.then(() => { live.delete(a); a.cancel(); });
}
const wait = (ms) => anim(root, [{ outlineOffset: '0px' }, { outlineOffset: '0px' }], ms);
const pos = ([x, y], s = 1) => `translate(${x}px, ${y}px) scale(${s})`;
const put = (el, at, show = true) => { el.style.transform = pos(at); el.style.opacity = show ? 1 : 0; };
/** A coin from one place to another, in a small arc. It stays where it lands. */
async function fly(el, from, to, ms = 900) {
  const mid = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2 - 34]; put(el, to);
  await anim(el, [{ transform: pos(from, 0.6), opacity: 0 }, { transform: pos(from), opacity: 1, offset: 0.15 }, { transform: pos(mid, 1.12), offset: 0.55 }, { transform: pos(to), opacity: 1 }], ms);
}
const coin = (n, text, plan) => { const c = $(`sc-coin${n}`); c.querySelector('text').textContent = text; c.classList.toggle('plan', plan); return c; };
const hide = (el) => { el.style.opacity = 0; return anim(el, [{ opacity: 1 }, { opacity: 0 }], 250); };
const pop = (el) => anim(el, [{ transform: 'scale(1)' }, { transform: 'scale(1.09)' }, { transform: 'scale(1)' }], 380);
const shake = (el) => anim(el, [0, -7, 7, -5, 5, 0].map((x) => ({ transform: `translateX(${x}px)` })), 420, 'linear');
const light = (s) => { root.dataset.light = s; };
function budget(from, to) { const f = $('sc-fill'); $('sc-left').textContent = `$${to} left`; f.style.transform = `scaleX(${to / 12})`; return anim(f, [{ transform: `scaleX(${from / 12})` }, { transform: `scaleX(${to / 12})` }], 600); }
const say = (h, r = '') => { $('scene-say').textContent = h; $('scene-res').textContent = r; };

// Each ask ends at the safe, which stands for the contracts. Only an accepted payment leaves it.
const SCENES = [
  { left: 12, say: 'The research agent buys data for $2.', async go() {
    const c = coin(1, '$2', true); await fly(c, AT.research, AT.safe); light('yes'); await pop($('sc-safe')); coin(1, '$2', false);
    await Promise.all([fly(c, AT.safe, AT.shop), budget(12, 10)]); await pop($('sc-shop')); return ['paid', 'Paid. Inside every limit.']; } },
  { left: 10, say: 'A fooled agent wants to pay a stranger.', async go() {
    const c = coin(1, '$3', true); await fly(c, AT.ops, AT.safe); light('no'); await shake($('sc-safe')); await fly(c, AT.safe, AT.ops, 700); await hide(c); return ['refused', 'Refused. Not on the list.']; } },
  { left: 10, say: 'This report costs $6. The agent\'s limit is $5.', async go() {
    const c = coin(1, '$6', true); await fly(c, AT.research, AT.safe); light('ask'); const o = $('sc-owner'); o.style.opacity = 1; await anim(o, [{ opacity: 0, transform: 'translateY(-26px)' }, { opacity: 1, transform: 'none' }], 450);
    await wait(700); await anim($('sc-key'), [{ transform: 'rotate(0deg)' }, { transform: 'rotate(90deg)' }], 450); light('yes'); coin(1, '$6', false); await fly(c, AT.safe, AT.shop); await pop($('sc-shop')); return ['owner', 'Approved once. The owner paid it.']; } },
  { left: 1, say: 'Only $1 is left. Both agents ask for it.', async go() {
    const a = coin(1, '$1', true), z = coin(2, '$1', true); await Promise.all([fly(a, AT.research, [276, 200]), fly(z, AT.ops, [324, 224])]); light('yes'); await pop($('sc-safe')); coin(1, '$1', false);
    await Promise.all([fly(a, [276, 200], AT.shop), budget(1, 0)]); light('no'); await shake($('sc-safe')); await fly(z, [324, 224], AT.ops, 700); await hide(z); return ['one', 'One paid, one refused.']; } },
];

async function play(n) {
  const me = ++run; for (const a of live) a.cancel(); live.clear();
  step = n; root.dataset.step = n; root.dataset.out = ''; light(''); put($('sc-coin1'), AT.research, false); put($('sc-coin2'), AT.ops, false); $('sc-owner').style.opacity = 0;
  for (const b of root.querySelectorAll('[data-scene]')) b.setAttribute('aria-pressed', String(Number(b.dataset.scene) === n));
  const s = SCENES[n]; say(s.say); $('sc-left').textContent = `$${s.left} left`; $('sc-fill').style.transform = `scaleX(${s.left / 12})`;
  try {
    await wait(500); const [out, words] = await s.go(); if (me !== run) return;
    say(s.say, words); root.dataset.out = out; if (calm.matches) return;
    await wait(2600); if (me === run) play((n + 1) % SCENES.length);
  } catch (e) { if (me === run && e.name !== 'AbortError') throw e; } // another situation was chosen
}
const turn = () => { for (const a of live) if (moves()) a.play(); else a.pause(); root.classList.toggle('still', !moves()); };
root.addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.id === 'scene-play') { paused = !paused; b.textContent = paused ? 'Play' : 'Pause'; turn(); }
  else { paused = false; $('scene-play').textContent = 'Pause'; turn(); play(Number(b.dataset.scene)); }
});
$('scene-play').hidden = calm.matches; calm.addEventListener('change', () => { $('scene-play').hidden = calm.matches; play(step); });
new IntersectionObserver((x) => { seen = x.at(-1).isIntersecting; turn(); }, { threshold: 0.2 }).observe(root);
play(0);

// Pictures further down the page move once, when they are first seen.
const once = new IntersectionObserver((x) => { for (const i of x) if (i.isIntersecting) { i.target.classList.add('in'); once.unobserve(i.target); } }, { threshold: 0.35 });
for (const el of document.querySelectorAll('.how li, #last-dollar')) once.observe(el);
