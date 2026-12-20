#!/usr/bin/env node
// Writes one real snapshot of what the testnet data shop sells, for the offline treasury. Read-only: it sends no transaction.
import { writeFileSync } from 'node:fs';
import { marketHour, marketDay, networkHealth } from '../x402/market-data.mjs';
const [hour, day, health] = [await marketHour(), await marketDay(), await networkHealth()];
writeFileSync(new URL('../web/agent/snapshot.json', import.meta.url), JSON.stringify({ taken: new Date().toISOString(), note: 'Real readings from Stellar testnet, saved once. Replayed as fixture data, not live.', 'market-hour': hour, 'market-day': day, 'network-health': health }) + '\n');
