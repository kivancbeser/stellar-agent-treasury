// Files of the MCP budget (testnet). Everything lives under one folder, HPQ_BUDGET_HOME or ~/.hpq-budget:
//   agent.json           what the MCP server may read: the agent's restricted key, a throwaway fee payer, the allowed shops
//   owner/owner.json     the owner's keys. The MCP server never opens this folder.
//   approvals/<id>.json  requests from the agent; approvals/<id>.result.json  the owner's answer
//   journal.json         every signed agent payment until the ledger says what happened to it
//   purchases/<id>.json the data an agent's own payment bought, so that it can be read again without paying
//   requests.lock        a folder that exists for the milliseconds in which one server process writes a request
//   calls.jsonl          what the MCP client called, when and with which result: no arguments, no data, no keys
// Files are written with mode 600 in folders with mode 700. They hold throwaway TESTNET keys only.
import { mkdirSync, readFileSync, writeFileSync, renameSync, rmdirSync, chmodSync, statSync, existsSync, readdirSync, appendFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, dirname } from 'node:path';
import { randomBytes } from 'node:crypto';

export const homeOf = (env = process.env) => env.HPQ_BUDGET_HOME || join(homedir(), '.hpq-budget');
export const pathsOf = (root) => ({ root, agent: join(root, 'agent.json'), ownerDir: join(root, 'owner'), owner: join(root, 'owner', 'owner.json'), approvals: join(root, 'approvals'), journal: join(root, 'journal.json'), purchases: join(root, 'purchases'), calls: join(root, 'calls.jsonl'), lock: join(root, 'requests.lock') });

/** Fields that only the owner's file may contain. An agent file with any of them is refused. */
export const OWNER_FIELDS = ['p256', 'mldsaSeed', 'passkey', 'emergencyKey'];

export function writePrivate(file, value) {
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  chmodSync(dirname(file), 0o700);
  const tmp = `${file}.${randomBytes(4).toString('hex')}.tmp`;
  writeFileSync(tmp, JSON.stringify(value, null, 2) + '\n', { mode: 0o600 });
  renameSync(tmp, file);
  chmodSync(file, 0o600);
}

const LOCK_WAIT_MS = 2_000, LOCK_STALE_MS = 10_000;
/**
 * Runs `work` while no other server process on this folder does the same. `work` must not be async: the lock is held for milliseconds.
 * A lock that a stopped program left behind is removed after ten seconds. A folder is the lock, because making one either works or fails.
 */
export function exclusive(lock, work) {
  mkdirSync(dirname(lock), { recursive: true, mode: 0o700 });
  for (const end = Date.now() + LOCK_WAIT_MS; ;) {
    try { mkdirSync(lock, { mode: 0o700 }); break; } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      try { if (Date.now() - statSync(lock).mtimeMs > LOCK_STALE_MS) { rmdirSync(lock); continue; } } catch { continue; } // gone meanwhile
      if (Date.now() > end) throw new Error('Another program is writing a request now. Nothing was asked. Try again.');
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5);
    }
  }
  try { return work(); } finally { try { rmdirSync(lock); } catch { /* already gone */ } }
}

/** Adds one line to a log. Creates the file, never the folder: without a set-up there is nothing to log. */
export function appendPrivate(file, value) {
  if (!existsSync(dirname(file))) return;
  appendFileSync(file, JSON.stringify(value) + '\n', { mode: 0o600 });
}

export function readJson(file, fallback = null) {
  if (!existsSync(file)) return fallback;
  const text = readFileSync(file, 'utf8');
  try { return JSON.parse(text); } catch { throw new Error(`${file} is not valid JSON`); } // the parser's own message quotes the file, which may hold a key
}

/** Refuses a key file that other users of this computer can read. */
export function assertPrivate(file) {
  const mode = statSync(file).mode & 0o777;
  if (mode & 0o077) throw new Error(`${file} can be read by other users (mode ${mode.toString(8)}). Run: chmod 600 "${file}"`);
}

export const listJson = (dir) => (existsSync(dir) ? readdirSync(dir).filter((f) => /^[0-9a-f]{12}\.json$/.test(f)).map((f) => f.slice(0, 12)) : []);
