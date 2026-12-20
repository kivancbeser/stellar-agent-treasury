#!/usr/bin/env node
// The agent treasury on Stellar TESTNET, end to end, with the same modules the page uses. Everything here is sent and checked for real.
// No model takes part: the requests are written down below. The owner is a script with throwaway software keys.
//   E2E_TESTNET_WRITE=1 node x402/treasury-testnet.mjs [--out docs/full-orbit/treasury-testnet.json]
//   E2E_TESTNET_WRITE=1 node x402/treasury-testnet.mjs --races 4 [--out file]     only the shared budget challenge, each time with a new treasury
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { parseAmount, formatAmount } from '../sdk/src/index.js';
import { createTestnetBackend, TESTNET_PAYEES as TO } from '../web/agent/testnet-backend.js';
import { LIVE, setUpTreasury, STEPS } from '../web/agent/testnet-setup.js';
import { createJournal } from '../web/agent/journal.js';
import { challenge } from '../web/agent/challenge.js';
import { handle } from './merchant.mjs';

if (process.env.E2E_TESTNET_WRITE !== '1') { console.error('This sends testnet transactions. Set E2E_TESTNET_WRITE=1.'); process.exit(2); }
const t0 = Date.now(), log = [], say = (what, d = {}) => { log.push({ what, ...d }); console.log(`${String(Math.round((Date.now() - t0) / 1000)).padStart(4)}s  ${what}`, ['outcome', 'name', 'code', 'amount', 'symbol', 'evidence'].map((k) => d[k]).filter(Boolean).join(' '), d.hash ?? ''); };
const slim = (r) => ({ agent: r.agent, outcome: r.outcome, evidence: r.evidence, name: r.name, code: r.code, amount: r.amount, symbol: r.symbol, to: r.to, hash: r.hash, ledger: r.ledger, networkFee: r.networkFee, fundsMoved: r.fundsMoved, left: { before: lefts(r.before), after: lefts(r.after) } });
const lefts = (s) => s && { shared: s.shared.leftUsd, ...Object.fromEntries(Object.entries(s.agents).map(([k, a]) => [k, a.leftUsd])), usdc: s.balances.USDC, xlm: s.balances.XLM };
const memory = new Map(), storage = { getItem: (k) => memory.get(k) ?? null, setItem: (k, v) => memory.set(k, v) };
async function open(label) {
  const state = {}, { session, ...keys } = await setUpTreasury({ state, onStep: (i, s) => s === 'done' && console.log(`      ${STEPS[i]}`) });
  say(`${label}: treasury created`, { account: session.account, limits: LIVE, transactions: state.txs });
  return createTestnetBackend({ session, ...keys, journal: createJournal({ scope: session.account, storage, locks: null }), shopUrl: (i) => `http://localhost/api/x402?item=${i}`, fetchImpl: (u, o) => handle(new Request(u, o)) });
}
const expect = (r, outcome, name) => { assert.equal(r.outcome, outcome, JSON.stringify({ ...r, before: 0, after: 0, data: 0 })); if (name) assert.equal(r.name, name); };

const races = process.argv.includes('--races') ? Number(process.argv[process.argv.indexOf('--races') + 1]) : 0;
if (!races) await everything();
for (let i = 0; i < Math.max(1, races); i++) await race(races ? `race ${i + 1}` : 'B');
async function everything() {
const b = await open('A'); let r;
const ask = async (what, agent, p, outcome, name) => { r = { ...await b.pay(agent, p), agent }; say(what, slim(r)); expect(r, outcome, name); if (outcome === 'refused') assert.deepEqual(lefts(r.after), lefts(r.before)); return r; };
await ask('research pays the approved shop in USDC', 'research', { symbol: 'USDC', to: TO.shop, amount: '1' }, 'confirmed');
await ask('operations pays its service in XLM', 'operations', { symbol: 'XLM', to: TO.ops, amount: '2' }, 'confirmed');
await ask('an address that is not approved', 'research', { symbol: 'USDC', to: TO.unlisted, amount: '0.5' }, 'refused', 'RecipientNotAllowed');
const big = await ask('above the limit per payment', 'research', { symbol: 'USDC', to: TO.shop, amount: '6' }, 'refused', 'PerTxLimitExceeded');
r = { ...await b.ownerPay({ id: 'request-1', agent: 'research', symbol: 'USDC', to: TO.shop, amount: '6', refusedBecause: big.name }), agent: 'research' }; say('the owner approves exactly that payment', slim(r)); expect(r, 'confirmed'); assert.equal(r.after.shared.leftUsd, r.before.shared.leftUsd);
await assert.rejects(b.ownerPay({ id: 'request-1', agent: 'research', symbol: 'USDC', to: TO.shop, amount: '6', refusedBecause: big.name }), /already made/); say('the same approval a second time: stopped before signing');
for (const [agent, item, name] of [['research', 'market-hour-usdc'], ['research', 'market-mirror-usdc', 'RecipientNotAllowed'], ['research', 'market-day-usdc', 'PerTxLimitExceeded'], ['operations', 'network-report-usdc'], ['operations', 'network-health']]) { r = { ...await b.buy(agent, item, () => {}), agent }; say(`x402: ${agent} buys ${item}`, { ...slim(r), delivered: r.data?.title ?? null }); expect(r, name ? 'refused' : 'paid', name); }
const t = await b.terms('market-day-usdc'); r = { ...await b.ownerBuy('market-day-usdc', { ...t, agent: 'research', refusedBecause: 'PerTxLimitExceeded' }, () => {}), agent: 'research' }; say('x402: the owner approves market-day-usdc', { ...slim(r), delivered: r.data?.title ?? null }); expect(r, 'paid');
say('owner suspends all agents', await b.suspend()); await ask('a payment while suspended', 'operations', { symbol: 'USDC', to: TO.ops, amount: '0.5' }, 'refused', 'Suspended');
say('owner resumes the agents', await b.resume()); await ask('the same payment after that', 'operations', { symbol: 'USDC', to: TO.ops, amount: '0.5' }, 'confirmed');
say('owner revokes the research agent', await b.revoke('research')); await ask('a payment by the revoked agent', 'research', { symbol: 'USDC', to: TO.shop, amount: '0.5' }, 'refused', 'SignatureInvalid'); await ask('the other agent still works', 'operations', { symbol: 'USDC', to: TO.ops, amount: '0.25' }, 'confirmed');
const end = await b.snapshot(); say('reconciled', { balances: end.balances, shared: end.shared, open: b.open().length }); assert.equal(b.open().length, 0);
}
async function race(label) {
const c = await open(label), x = await challenge(c, { onPayment: (p) => say(`challenge: ${p.agent} spends from the shared budget`, slim(p)) });
for (const p of x.results) say(`challenge, final request: ${p.agent}`, { ...slim(p), acceptedAlone: p.acceptedAlone });
const paid = x.results.filter((p) => p.outcome === 'confirmed'), moved = parseAmount(x.before.balances.USDC) - parseAmount(x.after.balances.USDC);
say('challenge result', { paid: paid.length, usdcMoved: formatAmount(moved), before: lefts(x.before), after: lefts(x.after) });
assert.equal(moved, paid.reduce((n, p) => n + parseAmount(p.amount), 0n)); assert.equal(c.open().length, 0);
}
const out = process.argv.includes('--out') ? process.argv[process.argv.indexOf('--out') + 1] : null;
if (out) writeFileSync(out, JSON.stringify({ date: new Date(t0).toISOString(), network: 'Stellar testnet', policy: 'agent-policy v7', model: 'none', owner: 'simulated by this script with throwaway software keys', steps: log }, null, 2) + '\n');
console.log('PASS'); process.exit(0);
