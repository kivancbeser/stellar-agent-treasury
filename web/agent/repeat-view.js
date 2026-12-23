// The warning on an approval request whose data another agent of the task already bought, is buying or also asks for.
// Built from the desk's repeatOf(): records of this task only, shown to the owner only. Escaped here; no data is shown.
import { esc } from '../receipt.js';
import { AGENTS } from './tools.js';
const name = (a) => esc(AGENTS[a]?.name ?? a), when = (iso) => `${iso.slice(0, 16).replace('T', ' ')} UTC`;

export function repeatHtml(w, item) {
  if (!w) return '';
  const out = [], kv = (k, v) => `<span>${k}</span><b>${v}</b>`;
  for (const b of w.bought) {
    const paid = `${esc(b.amount)} ${esc(b.asset)}`;
    if (b.reusable) out.push(`<p class="fine">${name(b.agent)} already bought ${esc(item)}, and it may be reused. Approving pays nothing: the data is handed over.</p>`);
    else if (b.different) out.push(`<p class="fine">${name(b.agent)} bought ${esc(item)} at ${esc(when(b.at))} for ${paid}. This is not the same purchase: ${esc(b.different)}.</p>`);
    else out.push(`<div class="notice tr-repeat" role="note"><p><b>This buys the same data again.</b> ${name(b.agent)} already purchased ${esc(item)} for ${paid}.</p><div class="kv">${kv('Bought', esc(when(b.at)))}${kv('Paid with', b.authorizedBy === 'owner' ? 'your approval' : 'its own budget')}${kv('Why it is not reused', esc(b.reason))}${kv('Extra cost if you approve', `${esc(w.extra.amount)} ${esc(w.extra.symbol)}`)}</div></div>`);
  }
  if (w.buying.length) out.push(`<p class="notice">${w.buying.map(name).join(', ')} is paying for the same item right now, with its own budget.</p>`);
  if (w.open.length) out.push(`<p class="notice">${w.open.map(name).join(', ')} already sent a payment for the same item, and its outcome is not known yet.</p>`);
  if (w.asked.length) out.push(`<p class="notice">${w.asked.map(name).join(', ')} also asks you for this item. Each approval is a separate payment.</p>`);
  return out.join('');
}
