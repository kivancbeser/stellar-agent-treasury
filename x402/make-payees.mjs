#!/usr/bin/env node
// Makes the two TESTNET payees of the agent treasury that can receive Circle's testnet USDC: a data shop and an address no
// owner approved. The keys exist in memory only and are gone when this ends, so nobody can spend what these addresses receive.
//   E2E_TESTNET_WRITE=1 node x402/make-payees.mjs
import { Asset, Horizon, Keypair, Operation, TransactionBuilder } from '@stellar/stellar-sdk';
if (process.env.E2E_TESTNET_WRITE !== '1') { console.error('This sends testnet transactions. Set E2E_TESTNET_WRITE=1.'); process.exit(2); }
const USDC = new Asset('USDC', 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5'), horizon = new Horizon.Server('https://horizon-testnet.stellar.org');
for (const name of ['shop', 'unlisted']) {
  const k = Keypair.random(); if (!(await fetch(`https://friendbot.stellar.org?addr=${k.publicKey()}`)).ok) throw new Error('Friendbot');
  const tx = new TransactionBuilder(await horizon.loadAccount(k.publicKey()), { fee: '10000', networkPassphrase: 'Test SDF Network ; September 2015' }).addOperation(Operation.changeTrust({ asset: USDC })).setTimeout(60).build(); tx.sign(k);
  console.log(name, k.publicKey(), (await horizon.submitTransaction(tx)).hash);
}
