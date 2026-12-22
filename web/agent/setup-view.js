// The set-up terms (setup-terms.js, describeSetup) as rows for a person. Shows every value that is signed; no value is written here.
import { esc } from '../receipt.js';
const short = (s) => `${s.slice(0, 6)}…${s.slice(-6)}`, code = (s) => `<code title="${esc(s)}">${esc(short(s))}</code>`, row = (k, v) => `<span>${esc(k)}</span><b>${v}</b>`;
const when = (s) => new Date(s * 1000).toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
const title = (s) => s[0].toUpperCase() + s.slice(1);

/** who(address) gives a known name or null. */
export function setupRows(t, { who = () => null } = {}) {
  const p = t.agents[0], named = (a) => `${who(a) ? esc(who(a)) : 'Unknown address'} ${code(a)}`;
  const asset = (x) => `${esc(x.symbol)} ${code(x.token)}, at most ${esc(x.perPayment)} per payment and ${esc(x.daily)} a day, only while its price is $${esc(x.priceBandUsd[0])} to $${esc(x.priceBandUsd[1])}`;
  const agent = (a) => `<h4>${esc(title(a.name))} Agent, rule ${esc(a.ruleId)}</h4><div class="kv">${[
    row('Agent key', code(a.publicKey)), row('At most', `$${esc(a.perPaymentUsd)} per payment, $${esc(a.dailyUsd)} in any 24 hours`), row('May pay only', a.recipients.map(named).join('<br>')),
    row('Assets', a.assets.map(asset).join('<br>')), row('Ends', `${esc(when(a.expiresAt))}, or at ledger ${esc(a.validUntilLedger)} if that comes first`), row('Permission', 'plain transfers. It cannot change limits, recipients or rules')].join('')}</div>`;
  return `<div class="kv">${row('Treasury account', code(t.account))}${row('Agent policy', `v${esc(p.policyVersion)}, ${esc(p.policyStatus)} ${code(p.policy)}`)}${row('Shared budget', `$${esc(p.sharedUsd)} for both agents together, any 24 hours`)}</div>${t.agents.map(agent).join('')}
    <h4>Stop switch, rule ${esc(t.stop.ruleId)}</h4><div class="kv">${row('First owner key alone', 'can suspend both agents or revoke one. This rule cannot pay or resume')}${row('Stop contract', code(t.stop.contract))}${row('Ends', t.stop.validUntilLedger == null ? 'never' : `ledger ${esc(t.stop.validUntilLedger)}`)}</div>`;
}
