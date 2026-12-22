// What a task asks for, read from its text by fixed rules: no model decides it. A two-agent task is complete only when
// the purchased evidence covers every need found here. When the rules find nothing, both datasets are needed, so an
// unreadable task can never be called complete on less evidence.
//   market-hour  prices over about the last hour      market-day  prices over about 20 to 24 hours
//   market       prices, any window                   network     Stellar network health
const NETWORK = /\bnetwork\b|\bledgers?\b|\bfees?\b|congest|\bhealth(y)?\b|\boperational\b|payment batch/;
const MARKET = /\bprices?\b|\bmarkets?\b|\b(xlm|btc|eth|sol)\b|volatil|\bmoved?\b|\bmoves\b/;
const HOUR = /\b(last|past|previous|this|one|1)\s+hour\b|\bhourly\b/;
const DAY = /\b(1[2-9]|2[0-4]|twenty(-four)?)[ -]?hours?\b|\b(last|past|previous)\s+day\b|\bdaily\b|\byesterday\b/;
export const LABELS = { 'market-hour': 'market prices for the last hour', 'market-day': 'market prices for about 20 hours', market: 'market data', network: 'network health' };

/** { needs: ['market-hour' | 'market-day' | 'market' | 'network', ...], basis } */
export function requirementsOf(task) {
  const t = String(task ?? '').toLowerCase().slice(0, 4000), net = NETWORK.test(t), mkt = MARKET.test(t) || HOUR.test(t) || DAY.test(t);
  if (!net && !mkt) return { needs: ['market', 'network'], basis: 'the fixed rules could not read what the task needs, so both datasets are required' };
  const windows = mkt ? [HOUR.test(t) && 'market-hour', DAY.test(t) && 'market-day'].filter(Boolean) : [];
  return { needs: [...(mkt ? (windows.length ? windows : ['market']) : []), ...(net ? ['network'] : [])], basis: 'read from the task text by fixed rules' };
}
/** The window a set of purchased prices covers, from the data itself. */
export const windowOf = (hours) => (hours > 0 && hours <= 3 ? 'market-hour' : hours >= 12 && hours <= 30 ? 'market-day' : null);
