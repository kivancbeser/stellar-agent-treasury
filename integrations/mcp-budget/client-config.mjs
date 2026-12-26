#!/usr/bin/env node
// Prints the settings that add the MCP budget to Claude Desktop or Claude Code, with the absolute paths of this computer.
// It prints only: no client's configuration is read or changed. No key is in the output; the server finds its own file.
//   node integrations/mcp-budget/client-config.mjs desktop | code | code-project   [--testnet | --data <folder>]
// --data: the offline server keeps its files in this folder, so that one test does not touch another's. Without --testnet: the offline demonstration (offline.mjs). With it: the testnet server (server.mjs, after owner.mjs setup).
import { realpathSync } from 'node:fs';
import { isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = (f) => fileURLToPath(new URL(f, import.meta.url));
/** `node`: the absolute path of Node, because an app started from the desktop often does not know the PATH of your terminal. */
export function entryOf({ testnet = false, data = null, node = process.execPath } = {}) {
  if (data !== null && testnet) throw new Error('--data is for the offline server. For testnet, set HPQ_BUDGET_HOME yourself.');
  if (data !== null && !isAbsolute(data ?? '')) throw new Error('--data: an absolute path, for example ~/hpq-test (your terminal expands ~)');
  return testnet ? { name: 'hpq-budget', command: node, args: [here('./server.mjs')] } : { name: 'hpq-budget-offline', command: node, args: [here('./offline.mjs'), 'serve'], ...(data ? { env: { HPQ_BUDGET_OFFLINE_HOME: data } } : {}) };
}
export const jsonOf = ({ name, command, args, env }) => JSON.stringify({ mcpServers: { [name]: { command, args, ...(env ? { env } : {}) } } }, null, 2);
const quote = (s) => (/^[\w./:@-]+$/.test(s) ? s : `'${s.replace(/'/g, "'\\''")}'`);
export const commandOf = ({ name, command, args, env = {} }) => ['claude', 'mcp', 'add', ...Object.entries(env).flatMap(([k, v]) => ['--env', `${k}=${v}`]), '--scope', 'local', name, '--', command, ...args].map(quote).join(' ');

if (process.argv[1] && fileURLToPath(import.meta.url) === realpathSync(process.argv[1])) {
  const [what, ...rest] = process.argv.slice(2), testnet = rest.includes('--testnet'), at = rest.indexOf('--data'); let e; try { e = entryOf({ testnet, data: at < 0 ? null : rest[at + 1] ?? '' }); } catch (x) { console.error(x.message); process.exit(2); }
  if (what === 'desktop') { console.log(jsonOf(e)); console.error('\nClaude Desktop: Settings > Developer > Edit Config. Add the entry under "mcpServers", save, quit the app completely, open it again.'); }
  else if (what === 'code') { console.log(commandOf(e)); console.error(`\nRun this in the folder you work in. Check with: claude mcp list. Undo with: claude mcp remove ${e.name}`); }
  else if (what === 'code-project') { console.log(jsonOf(e)); console.error('\nSave as .mcp.json in your own project. Claude Code asks before it uses a server from that file.'); }
  else { console.log('Usage: client-config.mjs desktop | code | code-project [--testnet | --data <folder>]'); process.exitCode = what ? 2 : 0; }
}
