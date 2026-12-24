// The overview: the recorded race for the last dollar, step by step, and the accounts of the recorded run. Both are read from the same two
// files as the judge tour. Nothing is sent, and no figure is written here: each one comes from a record.
import { esc } from './receipt.js';
import { contestHtml } from './agent/races.js';
import { ownerWords, runNotes, sourceNote } from './agent/recording.js';
import { notesHtml, theContests, theRun, totalsOf, tx, usd } from './judge.js';

const $ = (id) => document.getElementById(id);
const day = (d) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const calm = matchMedia('(prefers-reduced-motion: reduce)');

// ------------------------------------------------------------------ the race
const PAUSE = 1300; // milliseconds between two steps
let races = [], shown = 0, turn = 0;

/** What happens in each step, in words. The last step gives the result. */
function tell(r) {
  const [a] = r.requests, alone = r.requests.every((x) => x.acceptedAlone);
  return [`${usd(r.before)} of the shared budget is left.`,
    `Both agents ask for ${a.amount} ${a.symbol} at the same moment.${alone ? ' Alone, each request would pass.' : ''}`,
    `Both transactions reach ledger ${a.ledger}.`,
    `One paid, one refused. ${usd(r.after)} is left.`];
}
function step(n) {
  $('last-dollar').dataset.at = n;
  $('race-say').textContent = tell(races[shown])[n];
}
function drawRace() {
  turn++; // stops a replay that is still running
  const r = races[shown];
  $('last-dollar').innerHTML = `${contestHtml(r)}<p class="fine after">A script made the requests; no AI took part. We ran it ${races.length} times: always one paid, one refused.</p>`;
  $('race-kind').textContent = `RECORDED REPLAY · ${day(r.date)} · ${r.policy}`;
  $('race-n').textContent = `Race ${shown + 1} of ${races.length}`;
  $('race-prev').disabled = shown === 0; $('race-next').disabled = shown === races.length - 1;
  step(3);
}
async function playRace() {
  if (!races.length) return;
  const mine = ++turn;
  if (calm.matches) return step(3);
  for (let n = 0; n < 4; n++) {
    step(n);
    await new Promise((done) => setTimeout(done, PAUSE));
    if (mine !== turn) return;
  }
}
const loaded = theContests().then((all) => {
  if (!all.length) throw new Error('no contest in the record');
  races = all; drawRace(); $('race-ctl').hidden = false;
}).catch(() => { $('last-dollar').innerHTML = '<p class="fine">The record could not be loaded.</p>'; });

$('race-play').addEventListener('click', playRace);
$('race-prev').addEventListener('click', () => { shown--; drawRace(); });
$('race-next').addEventListener('click', () => { shown++; drawRace(); });
$('watch-race').addEventListener('click', async () => {
  $('race').scrollIntoView({ behavior: calm.matches ? 'auto' : 'smooth', block: 'start' });
  $('last-h').focus({ preventScroll: true });
  await loaded; playRace();
});

// ------------------------------------------------------------------ the accounts of the run
const sum = (list) => list.map((e) => `${esc(e.amount)} ${esc(e.symbol)}`).join(' + ');
const links = (list) => list.map((e) => tx(e.hash, 'Transaction')).join(' ');
/** Whole dollars and cents that add up: what is left is rounded down, and the rest counts as spent. */
export function poolOf({ limitUsd, leftUsd }) {
  const limit = Math.round(Number(limitUsd) * 100), left = Math.floor(Number(leftUsd) * 100 + 1e-6);
  return { limit: limit / 100, left: left / 100, spent: (limit - left) / 100 };
}
const line = (what, signer, amount, pool, proof = '') => `<tr><td>${what}<span class="fine">${signer}${proof ? `. ${proof}` : ''}</span></td><td>${amount}</td><td>${pool}</td></tr>`;

function accounts(r) {
  const t = totalsOf(r), pool = poolOf(t.shared), start = Number(r.meta.config.balances.USDC);
  const usdc = (list) => list.filter((e) => e.symbol === 'USDC').reduce((n, e) => n + Number(e.amount), 0), owner = usdc(t.owner), end = start - usdc(t.agent) - owner;
  return `<div class="money">
    <section id="pool-card"><h3>Agent shared budget</h3>
      <p class="spent">${usd(pool.spent)} / ${usd(pool.limit)} spent</p>
      <progress value="${pool.spent}" max="${pool.limit}" aria-label="Shared budget spent"></progress>
      <p class="sum"><b>${usd(pool.left)}</b> remaining</p></section>
    <section id="owner-card"><h3>Owner exception payments</h3><p class="out">Outside the agent budget</p>
      <p class="sum"><b>${usd(owner)}</b> paid</p><p class="fine">Approved by owner; does not consume agent pool.</p></section>
  </div>
  <table class="book"><thead><tr><th>What happened</th><th>Paid</th><th>From agent budget</th></tr></thead><tbody>
    ${line('An agent buys data', 'Signed by its own key', sum(t.agent), usd(pool.spent), links(t.agent))}
    ${line('A larger purchase needs the owner', 'Signed by both owner keys', sum(t.owner), '$0.00', links(t.owner))}
    ${line(`${t.reuses.length} purchases reused`, `${t.duplicates} duplicate payments`, 'Nothing', '$0.00')}
  </tbody><tfoot><tr><td>Treasury: ${start} to ${end} USDC</td><td>${usdc(t.agent) + owner} USDC</td><td>${usd(pool.spent)} of ${usd(pool.limit)}</td></tr></tfoot></table>
  <p class="fine">Driven by ${esc(r.meta.planner.name)}. 1 USDC counts at its Reflector price, rounded here to cents.${t.complete ? '' : ' The combined report is incomplete.'}${runNotes(r).length ? ' One agent\'s own report was incomplete.' : ''}</p>`;
}
theRun().then((r) => {
  $('run-facts').innerHTML = accounts(r);
  const w = ownerWords(r.meta.owner), made = r.meta.config.software?.commit;
  $('run-when').textContent = `RECORDED REPLAY · ${day(r.events[0].at)}${made ? ` · commit ${made.slice(0, 7)}` : ''}`;
  $('run-owner').innerHTML = `<b>${w.lead.replace('this payment', `the ${sum(totalsOf(r).owner)} payment`)}</b> ${w.notice}`; $('run-owner').hidden = false;
  $('run-notes').innerHTML = `${notesHtml(r)}<p class="fine">${esc(sourceNote(r))}</p>`;
}).catch(() => { $('run-facts').innerHTML = '<p class="fine">The recording could not be loaded.</p>'; });
