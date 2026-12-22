// A self-hosted TESTNET x402 facilitator: the official @x402/stellar `exact` scheme, unmodified.
// The only setting changed is the operator's fee ceiling (`maxTransactionFeeStroops`), which the Stellar x402
// specification leaves to the operator (default 50,000 stroops). Agent payments cost more because agent-policy
// writes three budget entries. Every verification rule of the official package stays on.
// The fee payer is a disposable Friendbot account created in memory: there is no stored secret.
import { Keypair } from '@stellar/stellar-sdk';
import { createEd25519Signer } from '@x402/stellar';
import { ExactStellarScheme } from '@x402/stellar/exact/facilitator';

// 2 test XLM. An agent's first payment creates its budget entries and cost 0.85 to 0.88 XLM on 22 December 2026,
// with a fee limit of 0.973 XLM at midnight; by morning it was over the earlier ceiling of 1 XLM and was refused.
export const FEE_CEILING_STROOPS = 20_000_000;

export async function createFacilitator({ maxFee = FEE_CEILING_STROOPS } = {}) {
  const kp = Keypair.random();
  const r = await fetch(`https://friendbot.stellar.org?addr=${kp.publicKey()}`);
  if (!r.ok) throw new Error('Friendbot did not fund the facilitator');
  return new ExactStellarScheme([createEd25519Signer(kp.secret(), 'stellar:testnet')], { maxTransactionFeeStroops: maxFee });
}
