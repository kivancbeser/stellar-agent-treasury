// The loop: one model turn, its tool calls through the desk, the results back. It ends in exactly one named state.
import { callsOf, BOUNDS } from './tools.js';
import { missingOf, missingText } from './status.js';
export const END = {
  delivered: 'The report was delivered.', 'no-report': 'The model stopped without delivering a report.', 'model-refused': 'The model declined the task.', 'cut-off': 'The model\'s answer was cut off.',
  turns: 'The run reached its limit of steps.', time: 'The run reached its time limit.', stopped: 'You stopped the run.', error: 'The run failed.',
};
/**
 * turn({ task } | { token, messages, results }) -> { token, messages, stop, usage, provider }.
 * Nothing here retries a failed turn: a retry could be charged twice, and the caller must see the failure.
 */
export async function runTask({ turn, desk, agent, task, maxTurns = 14, maxMs = 240_000, signal, now = () => Date.now() }) {
  const t0 = now(), usage = []; let provider = null, req = { agent, task }, state = 'turns', detail = null, turns = 0;
  const late = new AbortController(), timer = setTimeout(() => late.abort(), maxMs), both = signal ? AbortSignal.any([signal, late.signal]) : late.signal;
  const over = () => (signal?.aborted ? 'stopped' : late.signal.aborted || now() - t0 > maxMs ? 'time' : null);
  const stop = new Promise((ok) => both.addEventListener('abort', ok, { once: true }));
  desk.say('model', 'received the task', { task });
  try {
    while (turns < maxTurns) {
      const r = await turn(req, both); turns++; provider = r.provider; if (r.usage) usage.push(r.usage);
      if ((state = over())) break;
      if (r.stop === 'refusal') { state = 'model-refused'; break; } if (r.stop === 'max_tokens') { state = 'cut-off'; break; }
      const calls = callsOf(r.messages.at(-1).content);
      if (!calls.length) { state = 'no-report'; break; }
      const results = [];
      for (const [i, c] of calls.entries()) {
        const x = i >= BOUNDS.callsPerTurn ? { error: true, content: JSON.stringify({ error: `At most ${BOUNDS.callsPerTurn} calls in one step.` }) } : await Promise.race([desk.call(c.name, c.input), stop.then(() => null)]);
        if (!x) break; results.push({ id: c.id, ...x, content: x.content.length > BOUNDS.result ? JSON.stringify({ error: 'The result was too large to pass on.' }) : x.content });
      }
      if (desk.report) { state = 'delivered'; break; }
      if ((state = over())) break;
      req = { agent, token: r.token, messages: r.messages, results }; state = 'turns';
    }
  } catch (e) { state = over() ?? 'error'; detail = state === 'error' ? { code: e.code ?? null, message: String(e.message).slice(0, 300) } : null; }
  clearTimeout(timer); desk.close(state); const missing = missingOf(desk.items());
  const out = { state, text: END[state], detail, turns, seconds: Math.round((now() - t0) / 1000), usage, provider, report: desk.report, missing };
  desk.say('model', state !== 'delivered' ? 'ended without a result' : missing.length ? 'finished without all the data it asked for' : 'finished', { outcome: state, why: detail?.message ?? (missing.length && state === 'delivered' ? `Report delivered without ${missingText(missing)}.` : END[state]) });
  return out;
}

/** The hosted planner. Any failure is an error with a code, never a switch to something else. */
export const remoteTurn = (url = '/api/agent', fetchImpl = fetch) => async (req, signal) => {
  let r; try { r = await fetchImpl(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(req), signal }); } catch (e) { throw Object.assign(new Error('The model service could not be reached.'), { code: 'unreachable', cause: e }); }
  const body = await r.json().catch(() => null);
  if (!r.ok || !body?.messages) throw Object.assign(new Error(body?.error?.message ?? `The model service answered ${r.status}.`), { code: body?.error?.code ?? `http-${r.status}` });
  return body;
};
