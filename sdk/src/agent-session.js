// EXPERIMENTAL (v0.3.0, unaudited, TESTNET). One disposable agent treasury: a fresh OpenZeppelin smart account
// (admin rule = P-256 + ML-DSA-65; 44 for accounts made before that), agent rules on agent-policy and a passkey-only emergency rule on agent-brake.
// The same code runs in the browser playground, the tests and the x402 client, so the demo and the evidence match.
//
// Every decision comes from the chain: a payment is signed, simulated against current ledger state, and submitted
// only if the contracts accept it. A refusal carries the contract's own error code.
import { p256 } from '@noble/curves/nist.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { xdr, Address, Keypair, Operation, nativeToScVal, scValToNative } from '@stellar/stellar-sdk';
import { addr, u32, hex, unhex, concat, signerScVal, webauthnSigner, mldsa44Signer, mldsa65Signer, TxError } from './core.js';
import { createClient, TESTNET } from './client.js';
import { agentRecordKeys, estimateKeepAlive, planKeepAlive, readRuleIds, sendKeepAlive } from './ttl.js';
import { AGENT_ERRORS, AGENT_TESTNET, agentSigner, boundAgentKeyData, nextContextRuleId, planAgentDelegation, planAgentRemove, planEmergencyCall, planEmergencyRule, planResumeAgents, policyVersion, assertOneBudget, readAgentState, simulateAgentPayment } from './agent.js';

export const SESSION_TESTNET = {
  accountWasm: '223a4d56afb6c75f251e559d973e6f0b7893b300d3a67337714c4ee06cf71c2c',
  mldsaVerifier: 'CBHSPKS2ILUUEDKWUQS3ZB2IGNIL774TY374SX7IMI7C2SUMZFJH6ZZF',
  p256Verifier: 'CCEZKI36QYEIMICPD25KOMEEUSSBAKKGOWBMIFPJR5T7N2SEMKJWVSP6',
  reflector: 'CCYOZJCOPG34LLQQ7N24YXBM7LL62R7ONMZ3G6WZAAYPB5OYKOMJRN63',
  tokens: {
    XLM: { token: 'CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC', decimals: 7, band: ['0.01', '10'] },
    USDC: { token: 'CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA', decimals: 7, band: ['0.95', '1.05'] },
  },
};
const i128 = (n) => nativeToScVal(n, { type: 'i128' });
const DEC = 7;
/** Decimal string -> smallest units, without floating point. */
export function parseAmount(x, decimals = DEC) {
  const s = String(x).trim();
  if (!/^\d{1,12}(\.\d+)?$/.test(s)) throw new Error('Enter a positive decimal amount.');
  const [i, f = ''] = s.split('.');
  if (f.length > decimals) throw new Error(`At most ${decimals} decimals.`);
  return BigInt(i + f.padEnd(decimals, '0'));
}
export const formatAmount = (v, d = DEC) => { const s = BigInt(v).toString().padStart(d + 1, '0'); return `${s.slice(0, -d)}.${s.slice(-d)}`.replace(/\.?0+$/, ''); };

/**
 * A disposable P-256 key that produces WebAuthn-shaped assertions in software. It is NOT a passkey: no Touch ID,
 * no hardware, no user presence. Only for throwaway testnet accounts, always labelled as such in the UI.
 */
export function softwareP256Signer(secretHex, verifier, origin = 'https://disposable.invalid') {
  const sk = unhex(secretHex);
  const b64url = (u8) => { let s = ''; for (const b of u8) s += String.fromCharCode(b); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
  const te = new TextEncoder();
  return webauthnSigner({ verifier, kind: 'software-p256', publicKey: p256.getPublicKey(sk, false), async getAssertion(digest) {
    const authenticatorData = concat(sha256(te.encode(new URL(origin).hostname)), Uint8Array.of(0x05), new Uint8Array(4));
    const clientDataJSON = te.encode(JSON.stringify({ type: 'webauthn.get', challenge: b64url(digest), origin }));
    const signature = p256.sign(concat(authenticatorData, sha256(clientDataJSON)), sk, { lowS: true, format: 'der' });
    return { authenticatorData, clientDataJSON, signature };
  } });
}
/** The owner's post-quantum key by size. Refuses a size it does not know: falling back would sign with a key the account does not have. */
const MLDSA_SIGNERS = new Map([[44, mldsa44Signer], [65, mldsa65Signer]]);
const mldsaOf = (level) => { const make = MLDSA_SIGNERS.get(level); if (!make) throw new Error(`Unknown ML-DSA size ${JSON.stringify(level)}. Use 44 or 65.`); return make; };
const random32 = () => hex(globalThis.crypto.getRandomValues(new Uint8Array(32)));

/** Explains a contract error code. `retryAs: 'owner'` = the owner can still approve it with the hybrid rule. */
export function explainRefusal(codes = []) {
  const c = codes.find((x) => AGENT_ERRORS[x]) ?? codes[0];
  return { code: c ?? null, name: AGENT_ERRORS[c] ?? ({ 3002: 'RuleNotSatisfied', 3003: 'SignatureInvalid', 10: 'InsufficientBalance' }[c] ?? null) };
}

const HUMAN = {
  RecipientNotAllowed: 'This recipient is not on the agent\'s allow-list.', TokenNotAllowed: 'This asset is not allowed for the agent.',
  PerTxLimitExceeded: 'The amount is above the agent\'s limit per payment.', PerTxUnitLimitExceeded: 'The amount is above the agent\'s limit per payment.',
  AgentDailyLimitExceeded: 'The payment would exceed the agent\'s own 24-hour budget.', AgentUnitLimitExceeded: 'The payment would exceed the agent\'s own 24-hour budget.',
  PoolLimitExceeded: 'The payment would exceed the budget all agents share.', HistoryUnavailable: 'The record of recent spending is missing, so the contract refuses until 24 hours after the last payment.', HistoryFull: 'The agent reached its maximum number of payments in 24 hours.',
};
const FINAL = {
  Suspended: 'The owner suspended all agents.', Revoked: 'The owner revoked this agent.', Expired: 'This permission has expired.', SignatureInvalid: 'The agent\'s rule no longer exists for this key (revoked or expired).', RuleNotSatisfied: 'The rule no longer accepts this key (revoked or expired).',
  StalePrice: 'The oracle price is too old, so the contract refuses. Try again later.', PriceUnavailable: 'The oracle has no price, so the contract refuses.', PriceOutOfBounds: 'The oracle price is outside the allowed band, so the contract refuses.',
  WrongRule: 'The agent\'s key is bound to another rule.', InsufficientBalance: 'The account does not hold enough of this asset.',
};
/** Plain-language reason for a refusal, and whether asking a human to approve that exact payment makes sense. */
export const agentRefusalAdvice = (name) => ({ human: Object.hasOwn(HUMAN, name ?? ''), text: HUMAN[name] ?? FINAL[name] ?? 'The contract refused this call.' });

/** A new disposable agent key, for a plan that is shown before it is signed (planAgent, addAgent). */
export const newAgentSecret = () => Keypair.random().secret();

export class AgentSession {
  #external = new Map();
  /** @param {object} o state from `toJSON()`, or {} for a new one. `passkey`: optional real WebAuthn signer factory. */
  constructor({ client, state = {}, contracts = { ...SESSION_TESTNET, ...AGENT_TESTNET }, passkeySigner = null, fetchImpl = globalThis.fetch.bind(globalThis), onStep = () => {} } = {}) {
    Object.assign(this, { contracts, passkeyFactory: passkeySigner, fetch: fetchImpl, onStep });
    this.state = { v: 1, agents: [], ...state };
    // An account keeps the agent policy it was created with: another policy contract would mean a second shared budget.
    // Sessions saved before the address was stored were made with v7, or with a custom contract the caller passes in.
    if (this.state.account && !this.state.agentPolicy) this.state.agentPolicy = policyVersion(contracts.agentPolicy) === 8 ? AGENT_TESTNET.agentPolicy : contracts.agentPolicy;
    this.client = client ?? createClient({ readSource: this.state.feePayer ? Keypair.fromSecret(this.state.feePayer).publicKey() : undefined });
  }
  toJSON() { return this.state; }
  get account() { return this.state.account; }
  /** The agent-policy contract of this account. `contracts.agentPolicy` is only the choice for a new account. */
  get policy() { return this.state.agentPolicy ?? this.contracts.agentPolicy; }
  get feePayer() { return Keypair.fromSecret(this.state.feePayer); }
  /** The owner's first factor: a real device passkey if one was created, otherwise the disposable software key. */
  get firstFactor() {
    if (this.state.ownerKind === 'passkey') { if (!this.passkeyFactory) throw new Error('This account uses a device passkey.'); return this.passkeyFactory(this.state.passkey, this.contracts.p256Verifier); }
    return softwareP256Signer(this.state.p256, this.contracts.p256Verifier);
  }
  /** Sessions saved before the size was stored use ML-DSA-44. */
  get pq() { return mldsaOf(this.state.mldsaLevel === undefined ? 44 : this.state.mldsaLevel)(this.state.mldsaSeed, this.contracts.mldsaVerifier); }
  get owner() { return [this.firstFactor, this.pq]; }

  async #friendbot(pub) {
    const r = await this.fetch(`${TESTNET.friendbot}?addr=${pub}`);
    if (!r.ok && r.status !== 400) throw new Error('Friendbot did not answer. Try again in a minute.');
  }

  /** Creates a fresh account: fee payer (Friendbot), owner keys, account contract, starting balance. */
  async create({ ownerKind = 'software', passkey = null, startXlm = 50, mldsaLevel = 65 } = {}) {
    if (this.state.account) throw new Error('This session already has an account.');
    if (ownerKind === 'passkey' && !passkey) throw new Error('passkey required');
    mldsaOf(mldsaLevel);
    const payer = Keypair.random();
    Object.assign(this.state, { ownerKind, passkey, p256: ownerKind === 'software' ? hex(p256.utils.randomSecretKey()) : undefined, mldsaSeed: random32(), mldsaLevel, feePayer: payer.secret() });
    this.onStep('Funding a disposable fee payer with Friendbot');
    await this.#friendbot(payer.publicKey());
    this.client = createClient({ readSource: payer.publicKey() });
    this.onStep(`Deploying the smart account (rule 0 = first factor + ML-DSA-${mldsaLevel})`);
    const r = await this.client.sendOp(payer, Operation.createCustomContract({
      address: new Address(payer.publicKey()), wasmHash: unhex(this.contracts.accountWasm), salt: globalThis.crypto.getRandomValues(new Uint8Array(32)),
      constructorArgs: [xdr.ScVal.scvVec(this.owner.map(signerScVal)), xdr.ScVal.scvMap([])],
    }));
    this.state.account = scValToNative(r.result);
    this.state.agentPolicy = this.contracts.agentPolicy;
    this.state.adminRuleId = 0;
    if (!startXlm) return { account: this.state.account, deployHash: r.hash, fundHash: null };
    this.onStep('Moving test XLM into the smart account');
    const f = await this.client.sendOp(payer, Operation.invokeContractFunction({ contract: this.contracts.tokens.XLM.token, function: 'transfer',
      args: [addr(payer.publicKey()), addr(this.state.account), i128(BigInt(startXlm) * 10_000_000n)] }));
    return { account: this.state.account, deployHash: r.hash, fundHash: f.hash };
  }

  #call(o) { return this.client.invokeAsAccount({ feePayer: this.feePayer, account: this.account, onStep: () => {}, ...o }); }

  /** The exact call enableEmergency() makes: { contractId, fn, args }. Nothing is signed. */
  planEmergency() {
    const [step] = planEmergencyRule({ agentBrake: this.contracts.agentBrake, passkeySigner: this.firstFactor }).steps;
    return { contractId: this.account, fn: step.fn, args: step.args };
  }
  /** The exact call addAgent() makes when everything is fixed in advance: fixed = { secret, ruleId, expiresAt, validUntilLedger }. */
  planAgent(name, limits, fixed) {
    const { plan } = this.#delegation(name, limits, new Uint8Array(Keypair.fromSecret(fixed.secret).rawPublicKey()), fixed.ruleId, 0, fixed);
    return { contractId: this.account, fn: plan.steps[0].fn, args: plan.steps[0].args };
  }

  /** Passkey-only "stop" rule: it reaches agent-brake only, so it can suspend and revoke but never pay or resume. */
  async enableEmergency() {
    const id = await nextContextRuleId(this.client, this.account, this.feePayer.publicKey());
    const step = this.planEmergency();
    const r = await this.#call({ ...step, signers: this.owner, ruleIds: [this.state.adminRuleId] });
    this.state.emergencyRuleId = id;
    return { hash: r.hash, ruleId: id };
  }

  /**
   * Creates a restricted agent credential: a new ed25519 key bound to one (account, rule) pair.
   * limits = { symbols:['XLM'], maxPerTxUnits, maxPerTxUsd, dailyLimitUsd, poolLimitUsd, recipients:[], lifetimeSeconds }
   */
  async addAgent(name, limits, external = null, fixed = null) {
    // `fixed`: see planAgent. The call is then byte for byte the one that was planned, or it is not made.
    // `external` = { publicKey, sign(digest), label }: the key lives elsewhere (HSM, MPC cluster) and never enters this session.
    const key = external ? null : fixed ? Keypair.fromSecret(fixed.secret) : Keypair.random();
    const publicKey = external ? Uint8Array.from(external.publicKey) : new Uint8Array(key.rawPublicKey());
    await assertOneBudget(this.client, this.account, this.policy);
    const ruleId = await nextContextRuleId(this.client, this.account, this.feePayer.publicKey());
    if (fixed && fixed.ruleId !== ruleId) throw Object.assign(new Error(`The next rule of this account is ${ruleId}, not ${fixed.ruleId} as planned. Nothing was signed.`), { code: 'PLAN_CHANGED' });
    const { sequence } = await this.client.server.getLatestLedger();
    const { plan, config } = this.#delegation(name, limits, publicKey, ruleId, sequence, fixed);
    const r = await this.#call({ contractId: this.account, fn: plan.steps[0].fn, args: plan.steps[0].args, signers: this.owner, ruleIds: [this.state.adminRuleId] });
    if (external) this.#external.set(ruleId, external);
    const agent = { name, ruleId, secret: key?.secret(), publicKey: hex(publicKey), custody: external?.label ?? 'this session', purpose: limits.purpose, expiresAt: config.expiresAt, symbols: limits.symbols, recipients: limits.recipients, createdHash: r.hash };
    this.state.agents.push(agent);
    return { ...agent, secret: undefined, hash: r.hash };
  }
  /** Builds and validates the delegation call. Throws on a bad name or bad limits before anything is signed. */
  #delegation(name, limits, publicKey, ruleId, sequence, fixed = null) {
    const ledgerTime = Math.floor(Date.now() / 1000);
    const config = {
      oracle: this.contracts.reflector, maxPriceAge: 900,
      tokens: limits.symbols.map((s) => { const t = this.contracts.tokens[s]; return { token: t.token, asset: s, symbol: s, decimals: t.decimals, maxPerTxUnits: String(limits.maxPerTxUnits), dailyUnits: String(limits.dailyUnits ?? Number(limits.maxPerTxUnits) * 16), priceBandUsd: t.band }; }),
      recipients: limits.recipients, maxPerTxUsd: String(limits.maxPerTxUsd), dailyLimitUsd: String(limits.dailyLimitUsd), poolLimitUsd: String(limits.poolLimitUsd),
      expiresAt: fixed?.expiresAt ?? ledgerTime + limits.lifetimeSeconds,
    };
    const keyData = boundAgentKeyData({ publicKey, ruleId, account: this.account });
    const plan = planAgentDelegation({ agentPolicy: this.policy, agentSigner: { verifier: this.policy, keyData }, config, account: this.account, ruleId, name,
      validUntilLedger: fixed?.validUntilLedger ?? sequence + Math.ceil(limits.lifetimeSeconds / 4) + 720 });
    return { plan, config };
  }

  /**
   * Changes an agent: removes its whole rule, then adds a new one with a new key (both keys sign twice). The shared
   * budget keeps its history, so replacing an agent never resets what was already spent. If the second step fails the
   * agent is gone, not unrestricted: `addAgent` can be called again.
   */
  async replaceAgent(ruleId, name, limits, external = null) {
    this.agent(ruleId);
    this.#delegation(name, limits, new Uint8Array(32).fill(1), ruleId, 1); // a bad name or limit must fail before the old rule is removed
    await assertOneBudget(this.client, this.account, this.policy);
    const gone = await this.removeAgent(ruleId);
    return { ...await this.addAgent(name, limits, external), removedRuleId: ruleId, removedHash: gone.hash };
  }
  /** Removes an agent's rule from the account (both keys). Also frees its place: an account has at most 4 agents. */
  async removeAgent(ruleId) {
    const a = this.agent(ruleId), call = planAgentRemove({ ruleId });
    const r = await this.#call({ contractId: this.account, fn: call.fn, args: call.args, signers: this.owner, ruleIds: [this.state.adminRuleId] });
    this.state.agents = this.state.agents.filter((x) => x !== a); this.#external.delete(ruleId);
    return { outcome: 'confirmed', hash: r.hash, ruleId: this.state.adminRuleId };
  }

  agent(ruleId) { const a = this.state.agents.find((x) => x.ruleId === ruleId); if (!a) throw new Error(`no agent with rule ${ruleId}`); return a; }
  /** The agent's own signer. It holds no owner key and refuses to sign for any other rule. */
  agentSigner(ruleId) {
    const a = this.agent(ruleId), ext = this.#external.get(ruleId);
    if (!ext && !a.secret) throw new Error(`The key of agent "${a.name}" is held elsewhere (${a.custody}).`);
    const kp = ext ? null : Keypair.fromSecret(a.secret);
    return agentSigner({ verifier: this.policy, ruleId, keyData: boundAgentKeyData({ publicKey: unhex(a.publicKey), ruleId, account: this.account }),
      sign: async (d) => (ext ? ext.sign(d) : new Uint8Array(kp.sign(globalThis.Buffer ? globalThis.Buffer.from(d) : d))) });
  }

  transferArgs({ to, amount }) { return [addr(this.account), addr(to), i128(BigInt(amount))]; }
  /**
   * The agent's records that its first payment would otherwise extend (and pay rent for) inside that payment. Read-only.
   * `send: true` extends them to 30 days now, paid by this session's fee account. See ttl.js.
   */
  async keepAgentRecordsAlive(ruleId, { symbols = ['USDC', 'XLM'], lifeDays = 0, send = false } = {}) {
    const ids = await readRuleIds(this.client.server, this.account, ruleId);
    const plan = await planKeepAlive(this.client.server, agentRecordKeys({ account: this.account, policy: this.policy, version: policyVersion(this.policy) ?? 7, ruleId, tokens: symbols.map((x) => this.#token(x).token), ...ids }), { lifeDays });
    const estimate = await estimateKeepAlive(this.client.server, plan, { source: this.feePayer.publicKey(), passphrase: this.client.passphrase });
    return { plan, estimate, ...(send ? { sent: await sendKeepAlive(this.client, this.feePayer, plan) } : {}) };
  }

  #token(symbol) { const t = this.contracts.tokens[symbol]; if (!t) throw new Error(`unknown asset ${symbol}`); return t; }

  /** The agent tries to pay. `amount` is a decimal string. Never throws for a contract refusal. */
  async agentPay(ruleId, payment) { const p = await this.prepareAgentPay(ruleId, payment); return p.refused ?? p.send(); }
  /**
   * The same payment in two steps: signed and checked by the contract in simulation now, sent when `send()` is called.
   * Returns { refused } or { hash, send }. `feePayer`: pays the network fee instead of the session's account. Two agents that
   * send at the same moment need two fee payers, because one account's transactions must follow each other.
   */
  prepareAgentPay(ruleId, { symbol = 'XLM', to, amount, feePayer = this.feePayer }) {
    return this.#prepareTransfer({ symbol, to, units: parseAmount(amount, this.#token(symbol).decimals), feePayer, signers: [this.agentSigner(ruleId)], ruleId });
  }
  async #prepareTransfer({ symbol, to, units, feePayer, signers, ruleId }) {
    let p;
    try { p = await this.client.prepareAccountCall({ feePayer, account: this.account, contractId: this.#token(symbol).token, fn: 'transfer', args: this.transferArgs({ to, amount: units }), signers, ruleIds: [ruleId] }); } catch (e) { return { refused: this.refusal(e, ruleId) }; }
    return { hash: hex(p.tx.hash()), send: async () => {
      try { const r = await this.client.submit(p.tx, feePayer); return { outcome: 'confirmed', hash: r.hash, ruleId, feeStroops: r.feeChargedStroops, ledger: r.ledger }; } catch (e) { return this.refusal(e, ruleId); }
    } };
  }
  /** Turns a contract refusal into data; rethrows anything that is not one (network, programming errors). */
  refusal(e, ruleId) {
    if (!(e instanceof TxError)) throw e;
    const x = explainRefusal(e.codes);
    if (!e.codes?.length && !e.hash && !/HostError|Error\(/.test(e.message)) throw e; // network trouble is not a refusal
    return { outcome: e.hash ? 'failed-on-chain' : 'refused', hash: e.hash ?? null, ruleId, ...x, message: e.message.slice(0, 300), ...(e.feeChargedStroops >= 0 ? { feeStroops: e.feeChargedStroops, ledger: e.ledger } : {}) };
  }

  /** Explains a payment check by check from live on-chain state (a model: the chain decides). */
  async explain(ruleId, { symbol = 'XLM', to, amount }) {
    const st = await readAgentState(this.client, this.policy, this.account, ruleId);
    return { state: st, sim: simulateAgentPayment(st, { token: this.#token(symbol).token, to, amount: String(amount) }) };
  }
  readAgent(ruleId) { return readAgentState(this.client, this.policy, this.account, ruleId); }

  /** Freezes an exact payment for human review. Approving it signs this call once and grants nothing else. */
  requestApproval({ ruleId, symbol = 'XLM', to, amount, reason, x402 = null }) {
    const units = parseAmount(amount, this.#token(symbol).decimals).toString();
    return Object.freeze({ id: random32().slice(0, 12), ruleId, agent: this.agent(ruleId).name, account: this.account, symbol, token: this.#token(symbol).token, to, amount: String(amount), units, reason, x402, createdAt: Date.now() });
  }
  /** Owner approval: passkey + ML-DSA over the exact transfer (nonce + expiry ledger make it single use). */
  async approve(req) {
    this.#sameRequest(req);
    const r = await this.#call({ contractId: req.token, fn: 'transfer', args: this.transferArgs({ to: req.to, amount: req.units }), signers: this.owner, ruleIds: [this.state.adminRuleId] });
    return { outcome: 'confirmed', hash: r.hash, ruleId: this.state.adminRuleId };
  }

  #sameRequest(req) { if (req.account !== this.account || req.token !== this.#token(req.symbol).token || parseAmount(req.amount).toString() !== req.units) throw new Error('The request does not match this account.'); }
  /** The same approval in two steps, like prepareAgentPay(): the transaction hash is known before anything is sent. */
  async prepareApproval(req) { this.#sameRequest(req); return this.#prepareTransfer({ symbol: req.symbol, to: req.to, units: req.units, feePayer: this.feePayer, signers: this.owner, ruleId: this.state.adminRuleId }); }

  async #emergency(action, agentRuleId) {
    if (this.state.emergencyRuleId == null) throw new Error('The emergency rule is not enabled on this account.');
    const p = planEmergencyCall({ agentBrake: this.contracts.agentBrake, agentPolicy: this.policy, account: this.account, emergencyRuleId: this.state.emergencyRuleId, action, agentRuleId });
    const r = await this.#call({ contractId: p.contractId, fn: p.fn, args: p.args, signers: [this.firstFactor], ruleIds: p.ruleIds });
    return { outcome: 'confirmed', hash: r.hash };
  }
  suspend() { return this.#emergency('suspend'); }
  revoke(ruleId) { return this.#emergency('revoke', ruleId); }
  async resume() {
    const p = planResumeAgents({ agentPolicy: this.policy, account: this.account, adminRuleId: this.state.adminRuleId });
    const r = await this.#call({ contractId: p.contractId, fn: p.fn, args: p.args, signers: this.owner, ruleIds: p.ruleIds });
    return { outcome: 'confirmed', hash: r.hash };
  }
  /** Moves tokens the fee payer holds itself into a smart account (setting up a treasury). Signed by the fee payer only. */
  async fundToken({ symbol = 'XLM', to = this.account, amount }) {
    const t = this.#token(symbol), r = await this.client.sendOp(this.feePayer, Operation.invokeContractFunction({ contract: t.token, function: 'transfer', args: [addr(this.feePayer.publicKey()), addr(to), i128(parseAmount(amount, t.decimals))] }));
    return { outcome: 'confirmed', hash: r.hash };
  }
  async balance(symbol = 'XLM') { return formatAmount(await this.client.view(this.#token(symbol).token, 'balance', [addr(this.account)])); }

  /**
   * A signed but NOT submitted transfer, as base64 XDR: the x402 `exact` Stellar payload. `by` = agent rule id, or
   * 'owner' for a human-approved payment. The auth entry expires after `ledgers` ledgers.
   */
  async signedTransferXdr({ token, to, units, by, ledgers }) {
    const c = createClient({ readSource: this.feePayer.publicKey(), authValidityLedgers: ledgers });
    const human = by === 'owner';
    const p = await c.prepareAccountCall({ feePayer: this.feePayer, account: this.account, contractId: token, fn: 'transfer', args: this.transferArgs({ to, amount: units }),
      signers: human ? this.owner : [this.agentSigner(by)], ruleIds: [human ? this.state.adminRuleId : by] });
    return { xdr: p.tx.toXDR(), minResourceFee: p.minResourceFee, signedAtLedger: p.signedAtLedger, expiresLedger: p.expiresLedger };
  }
}
