// The comparison card in the agent treasury: the same work with and without data sharing. Every figure is computed by
// agent/sharing-lab.js when it is shown. Nothing is recorded, sent or signed.
import { LAB, ROWS, compareSharing } from './agent/sharing-lab.js';
import { esc } from './receipt.js';
const $ = (id) => document.getElementById(id), form = $('sl-form'), NAMES = { research: 'Research', operations: 'Operations' }, ITEM = { 'market-hour': 'hourly prices', 'market-day': 'daily prices' };
let snapshot = null, turn = 0;
for (const k of ['hourPrice', 'dayPrice', 'tasks']) Object.assign(form.elements[k], { min: LAB[k].min, max: LAB[k].max, step: LAB[k].step, defaultValue: String(LAB[k].value), value: String(LAB[k].value) });
form.elements.block.innerHTML = Object.entries(LAB.blocks).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('');

const told = (r) => r.line.filter((x) => x.task === 1).map((x) => `<li class="${x.how === 'reused' ? 'reuse' : ''}"><b>${NAMES[x.agent]}</b> ${ITEM[x.item]}: ${esc(x.how)}${x.amount === '0' ? '' : `, ${esc(x.amount)} USDC`}</li>`).join('');
async function draw() {
  const me = ++turn, f = form.elements; for (const k of ['hourPrice', 'dayPrice', 'tasks']) f[k].closest('label').querySelector('b').textContent = k === 'tasks' ? f[k].value : `${f[k].value} USDC`;
  let r; try { snapshot ??= await (await fetch('agent/snapshot.json')).json(); r = await compareSharing({ snapshot, hourPrice: f.hourPrice.value, dayPrice: f.dayPrice.value, tasks: f.tasks.value, block: f.block.value }); } catch { $('sl-out').innerHTML = '<p class="notice">The comparison could not be calculated. Reload the page.</p>'; return; }
  if (me !== turn) return; // a newer setting is being calculated
  const same = Number(r.difference) === 0;
  $('sl-out').innerHTML = `<p class="sl-sum">${same ? `<b>No difference.</b> ${r.settings.block === 'licence' ? 'The seller does not allow reuse, so each agent buys for itself.' : 'The data is older than 15 minutes when the second agent asks, so it buys newer data.'}` : `In this simulation the same work costs <b>${esc(r.on.spent)} USDC</b> with sharing and <b>${esc(r.off.spent)} USDC</b> without, and you would approve <b>${r.on.ownerApprovals}</b> instead of <b>${r.off.ownerApprovals}</b> payments.`}</p>
    <div class="scrollx"><table class="support sl-table"><thead><tr><th scope="col">Same agents, limits, prices and task</th><th scope="col">Sharing on</th><th scope="col">Sharing off</th></tr></thead><tbody>${ROWS.map(([name, get]) => `<tr><th scope="row">${esc(name)}</th><td>${esc(String(get(r.on)))}</td><td>${esc(String(get(r.off)))}</td></tr>`).join('')}</tbody></table></div>
    <details><summary>Who got what in the first task</summary><div class="sl-two"><div><h3>Sharing on</h3><ol>${told(r.on)}</ol></div><div><h3>Sharing off</h3><ol>${told(r.off)}</ol></div></div></details>`;
}
form.addEventListener('input', draw); form.addEventListener('submit', (e) => e.preventDefault());
let shown = false; const first = () => { if (!shown) { shown = true; draw(); } };
addEventListener('view', (e) => { if (e.detail === 'treasury') first(); }); if (/^#treasury/.test(location.hash)) first();
