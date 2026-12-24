// The developer examples run as written, offline, and the interfaces that DEVELOPERS.md names exist.   node --test scripts/test-examples.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as sdk from '../sdk/src/index.js';
import { createDesk } from '../web/agent/desk.js';
import { createRegistry } from '../web/agent/registry.js';
import { createSimulation } from '../web/agent/simulation.js';
const ROOT = fileURLToPath(new URL('..', import.meta.url)), read = (f) => readFileSync(ROOT + f, 'utf8');
const run = (f) => spawnSync('node', [f], { cwd: ROOT, encoding: 'utf8', timeout: 30_000, env: { PATH: process.env.PATH, HOME: '/nonexistent' } });

test('starter: limits, refusals, one winner for the last dollar, an owner approval, accounts that add up', () => {
  const r = run('examples/agent-treasury-starter/index.mjs'); assert.equal(r.status, 0, r.stderr);
  for (const line of read('examples/agent-treasury-starter/README.md').match(/Expected output:\n```\n([\s\S]*?)```/)[1].trim().split('\n')) assert.ok(r.stdout.includes(line.trim()), `README line is not printed: ${line}`);
});
test('team: one purchase, one reuse without a payment, one owner request, two payments in all', () => {
  const r = run('examples/agent-treasury-starter/team.mjs'); assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /research: paid[\s\S]*operations: reused, paid nothing[\s\S]*request waiting[\s\S]*approved and paid[\s\S]*payments: 2\. Shared budget left: \$28 of \$30/);
});
test('the testnet example refuses to start without the explicit switch', () => { const r = run('examples/agent-treasury-starter/testnet.mjs'); assert.equal(r.status, 2); assert.match(r.stderr, /E2E_TESTNET_WRITE=1/); });
test('every function DEVELOPERS.md uses exists', () => {
  for (const f of ['AgentSession', 'agentRefusalAdvice', 'payX402', 'findTransfer']) assert.equal(typeof sdk[f], 'function', f);
  for (const m of ['create', 'addAgent', 'agentPay', 'requestApproval', 'approve']) assert.equal(typeof sdk.AgentSession.prototype[m], 'function', m);
  const backend = createSimulation({ snapshot: JSON.parse(read('web/agent/snapshot.json')) }), desk = createDesk({ backend, agent: 'research', registry: createRegistry({ treasury: backend.account(), task: 't' }) });
  for (const m of ['call', 'decide', 'requests']) assert.equal(typeof desk[m], 'function', m);
});
test('links between the documents point to files that exist', () => {
  const docs = ['README.md', 'REVIEW.md', 'SECURITY.md', 'docs/README.md', 'docs/JUDGE_GUIDE.md', 'docs/v030/JUDGE_GUIDE_v0.3.0.md', ...readdirSync(`${ROOT}docs/full-orbit`).filter((f) => f.endsWith('.md')).map((f) => `docs/full-orbit/${f}`), 'examples/agent-treasury-starter/README.md', 'integrations/mcp-budget/README.md'], broken = [];
  for (const d of docs) for (const [, to] of read(d).replace(/```[\s\S]*?```/g, '').matchAll(/\]\(([^)\s]+)\)/g)) {
    if (/^(https?:|mailto:)/.test(to)) continue; const [path, anchor] = to.split('#'), file = path ? fileURLToPath(new URL(path, `file://${ROOT}${d}`)) : ROOT + d;
    if (!existsSync(file)) { broken.push(`${d}: ${to}`); continue; }
    if (anchor && file.endsWith('.md')) { const ids = readFileSync(file, 'utf8').split('\n').filter((l) => /^#+ /.test(l)).map((l) => l.replace(/^#+ /, '').trim().toLowerCase().replace(/[^\p{L}\p{N} _-]/gu, '').replace(/ /g, '-')); if (!ids.includes(anchor)) broken.push(`${d}: ${to} (no such heading)`); }
  }
  assert.deepEqual(broken, []);
});
test('README: its offline commands are the ones CI runs, never the testnet job', () => {
  const block = read('README.md').match(/<!-- same as ci\.yml -->\n```bash\n([\s\S]*?)```/)?.[1]; assert.ok(block, 'the block of CI commands is missing');
  const js = read('.github/workflows/ci.yml').match(/\n {2}js:[\s\S]*?(?=\n {2}testnet:)/)[0], wanted = js.match(/node (--test )?(scripts|x402)\/[^\n]*/g);
  assert.ok(wanted.length >= 11); for (const c of wanted) assert.ok(block.split('\n').includes(c), `not in the README: ${c}`);
  for (const c of ['npm run typecheck', 'npm audit --omit=dev', 'cargo test --locked', 'vendor-web.sh']) assert.ok(block.includes(c), c);
  assert.doesNotMatch(block, /E2E_TESTNET_WRITE|testnet\.mjs|node --test *$/m);
});
test('README: the contract addresses are the ones the SDK uses', () => {
  const t = read('README.md'), a = sdk.AGENT_TESTNET, s = sdk.SESSION_TESTNET;
  for (const id of [a.agentPolicy, a.agentBrake, a.agentPolicyV8, s.mldsaVerifier, s.p256Verifier]) assert.ok(t.includes(id), id);
  assert.match(t.split('\n').find((l) => l.includes(a.agentPolicyV8)), /experimental/i);
});
