#!/usr/bin/env node
// EXPERIMENTAL, Stellar TESTNET only. An MCP server that gives an AI agent a budget instead of a key. It holds the agent's
// restricted key; the agent-policy contract decides every payment. The owner's keys are in another file that this process never
// opens. Set-up: node integrations/mcp-budget/owner.mjs setup. Without money, keys or a network: node integrations/mcp-budget/offline.mjs
import { homeOf, pathsOf } from './store.mjs';
import { createBudget, loadAgentConfig } from './budget.mjs';
import { serveMcp } from './protocol.mjs';

const paths = pathsOf(homeOf());
let budget = null, startError = null;
try { budget = createBudget({ paths, config: loadAgentConfig(paths) }); } catch (e) { startError = String(e.message ?? e); console.error(`mcp-budget: ${startError}`); }
serveMcp({ paths, budget, startError });
