// TESTNET only: official Circle testnet USDC without a faucet. A throwaway account buys it on the testnet exchange with test XLM.
import { Account, Address, Asset, Keypair, Operation, TransactionBuilder } from '@stellar/stellar-sdk';
import { TESTNET, createClient } from './client.js';
import { SESSION_TESTNET, parseAmount } from './agent-session.js';

const ISSUER = 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5';
/** A funded throwaway account. Pass the secret of an earlier one to use it again. */
export async function throwawayAccount(secret = null, fetchImpl = globalThis.fetch.bind(globalThis)) {
  const key = secret ? Keypair.fromSecret(secret) : Keypair.random(), r = secret ? { ok: true } : await fetchImpl(`${TESTNET.friendbot}?addr=${key.publicKey()}`);
  if (!r.ok && r.status !== 400) throw new Error('Friendbot did not answer. Try again in a minute.');
  return key;
}
/** Makes sure `key` holds at least `amount` USDC. Returns { hash } of the purchase, or { hash: null } when it already does. */
export async function buyTestnetUsdc(key, amount) {
  const USDC = new Asset('USDC', ISSUER), { token, decimals } = SESSION_TESTNET.tokens.USDC, pub = key.publicKey(), c = createClient({ readSource: pub });
  if (USDC.contractId(TESTNET.passphrase) !== token) throw new Error('The USDC address of the SDK does not match Circle\'s testnet issuer.');
  const have = await c.view(token, 'balance', [new Address(pub).toScVal()]).catch(() => 0n); // without a trustline the read fails
  if (BigInt(have) >= parseAmount(amount, decimals)) return { hash: null };
  const seq = (await c.server.getAccount(pub)).sequenceNumber();
  const tx = new TransactionBuilder(new Account(pub, seq), { fee: '100000', networkPassphrase: TESTNET.passphrase }).addOperation(Operation.changeTrust({ asset: USDC }))
    .addOperation(Operation.pathPaymentStrictReceive({ sendAsset: Asset.native(), sendMax: '2000', destination: pub, destAsset: USDC, destAmount: String(amount), path: [] })).setTimeout(60).build();
  return { hash: (await c.submit(tx, key)).hash };
}
