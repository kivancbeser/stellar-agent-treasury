// What the visitor of the treasury page should know right now: which of four steps this is, what happens, and what comes next.
// Pure: it turns a state into words. It starts nothing and approves nothing.
export const GUIDE_STEPS = ['Treasury', 'Task', 'Your decision', 'Result'];

/** s = { testnet, ready, model, busy, waiting (requests of this run), signing, done } -> { step (1 to 4), line, review } */
export function guideOf({ testnet, ready, model, busy, waiting, signing, done }) {
  if (!ready) return { step: 1, line: 'Create your test treasury. It takes about a minute, with free test money.', review: false };
  if (busy && signing) return { step: 3, line: 'The payment you approved is being paid. Nothing to do.', review: false };
  if (busy && waiting) return { step: 3, line: waiting === 1 ? 'A payment needs your decision.' : `${waiting} payments need your decision.`, review: true };
  if (busy) return { step: 3, line: 'The agents are working. Nothing to do: you are asked when a payment needs you.', review: false };
  if (done) return { step: 4, line: 'Finished. The result is below; you can save the run there.', review: false };
  if (!model) return { step: 2, line: 'A live run is not possible here. Watch the recorded run, or run the walkthrough without AI.', review: false };
  return { step: 2, line: testnet ? 'Write the task and start it. It makes real testnet payments, with test money.' : 'Write the task and start it. Payments are simulated: no transaction is sent.', review: false };
}

const SETUP = ['Creating the smart account and moving test XLM into it.', 'Adding the stop switch.', 'Buying test USDC on the testnet exchange and moving it into the treasury.', 'Adding the Research Agent with the limits you approved.', 'Adding the Operations Agent with the limits you approved.', 'Reading the rules back from the ledger and comparing them with what you approved.', 'Paying the storage of the agents\' records in advance.'];
const SIGNED = [1, 3, 4]; // the steps the owner signs
export const setupLine = (i, passkey) => `${SETUP[i]} ${passkey && SIGNED.includes(i) ? 'Your device asks for Touch ID or its lock.' : 'Nothing to do.'}`;
export const startTitle = (payments) => (payments === 'testnet' ? 'Start with real testnet payments?' : 'Start a simulated run?');
