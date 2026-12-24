// Imported first by every test that sends testnet transactions: without the opt-in it stops before anything is created or sent.
// A bare `node --test` finds and starts all of them by itself.
if (process.env.E2E_TESTNET_WRITE !== '1') { console.error('This sends testnet transactions. Set E2E_TESTNET_WRITE=1.'); process.exit(2); }
