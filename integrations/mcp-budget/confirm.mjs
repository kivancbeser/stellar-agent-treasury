// One question to the owner, answered by a person at a terminal. An AI tool that can run commands could otherwise pipe a "yes" into
// the owner's command. This stops the easy way, not a determined program with the owner's files: keep those where the agent cannot read.
import { createInterface } from 'node:readline';

export function assertPerson(input = process.stdin) {
  if (!input.isTTY) throw new Error('Approving needs a person at a terminal: the answer cannot be piped in. Open your own terminal and run the command there.');
}
/** True only for the typed word "yes". */
export function confirmYes(question, { input = process.stdin, output = process.stdout } = {}) {
  assertPerson(input);
  return new Promise((ok) => {
    output.write(question); const rl = createInterface({ input }); let done = false;
    const end = (v) => { if (!done) { done = true; ok(v === 'yes'); rl.close(); } };
    rl.once('line', (l) => end(l.trim())); rl.once('close', () => end(''));
  });
}
