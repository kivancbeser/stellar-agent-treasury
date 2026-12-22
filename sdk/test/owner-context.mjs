// Test helper: the digest and signing context of one owner payment, built as sdk/src/client.js builds them. No network.
import { xdr, Address, StrKey, hash, nativeToScVal } from '@stellar/stellar-sdk';
import { SESSION_TESTNET, TESTNET, addr, authDigest } from '../src/index.js';
export const ACCOUNT = StrKey.encodeContract(Buffer.alloc(32, 7)), PAYEE = 'GB2YCWAXAGFKVFDVYZKEDJTP252PZNJHIIOEH5ANZEJIRZLG3UO2G5QA', USDC = SESSION_TESTNET.tokens.USDC.token;
/** { digest, context, call }: `call` is what the page arms (args as text, so that it can cross into a browser). */
export function ownerPayment(units, nonce = '42') {
  const invocation = new xdr.SorobanAuthorizedInvocation({ subInvocations: [], function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(new xdr.InvokeContractArgs({ contractAddress: new Address(USDC).toScAddress(), functionName: 'transfer', args: [addr(ACCOUNT), addr(PAYEE), nativeToScVal(BigInt(units), { type: 'i128' })] })) });
  const authorization = new Uint8Array(xdr.HashIdPreimage.envelopeTypeSorobanAuthorization(new xdr.HashIdPreimageSorobanAuthorization({ networkId: hash(Buffer.from(TESTNET.passphrase)), nonce: xdr.Int64.fromString(nonce), signatureExpirationLedger: 1100, invocation })).toXDR());
  return { digest: [...authDigest(ACCOUNT, new Uint8Array(hash(Buffer.from(authorization))), [0])], context: { account: ACCOUNT, ruleIds: [0], authorization: [...authorization] }, call: { account: ACCOUNT, contractId: USDC, fn: 'transfer', args: [ACCOUNT, PAYEE, String(units)], ruleIds: [0] } };
}
