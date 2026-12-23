// Compares two recordings of the treasury page (agent-run/2). Reads two files, prints Markdown. Sends nothing, changes nothing.
// Usage: node scripts/compare-runs.mjs <run a.json> <run b.json>      docs/full-orbit/SHARING-COMPARISON.md
import { readFileSync } from 'node:fs';
import { checkRecording } from '../web/agent/recording.js';
import { compareRuns, comparisonText } from './lib/compare-runs.mjs';
const files = process.argv.slice(2); if (files.length !== 2) { console.error('Usage: node scripts/compare-runs.mjs <run a.json> <run b.json>'); process.exit(2); }
console.log(comparisonText(compareRuns(...files.map((f) => checkRecording(readFileSync(f, 'utf8')))), files.map((f) => f.split('/').at(-1))));
