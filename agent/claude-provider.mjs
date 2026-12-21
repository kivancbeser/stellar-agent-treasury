// Claude through the official Anthropic SDK. Server only: the credential stays in this process and is never logged or returned.
// The SDK is loaded on first use, so everything else works without it. Any other provider needs the same two things:
// { kind: 'model', name, complete({ system, tools, messages, signal }) -> { content, stop, usage, model } }.
import { costOf } from './pricing.mjs';

export class ProviderError extends Error { constructor(code, message) { super(message); this.code = code; } }
const PROBLEM = { 400: ['bad-request', 'The model service rejected the request.'], 401: ['credential', 'The model credential was not accepted.'], 403: ['credential', 'The model credential has no permission for this.'], 404: ['model', 'This model is not available to the credential.'], 429: ['busy', 'The model service is rate limited right now.'], 529: ['busy', 'The model service is overloaded right now.'] };

/** The class of an SDK error, such as APIConnectionError. A name from code, never text from the request. */
const kind = (e) => String(e?.constructor?.name ?? 'Error').replace(/[^A-Za-z]/g, '').slice(0, 40);
/** The original error may quote the request, so only a fixed text, a status or an error class leaves this file. */
const problem = (e) => { const [code, text] = PROBLEM[e?.status] ?? (!e?.status && /auth|credential|api.?key|token/i.test(String(e?.message)) ? ['credential', 'No model credential was found on this server.'] : /Timeout/.test(kind(e)) ? ['timeout', 'The model service did not answer in time.'] : e?.status >= 500 ? ['unavailable', `The model service failed (HTTP ${Number(e.status)}).`] : ['unavailable', `The model service could not be reached (${kind(e)}).`]); return new ProviderError(code, text); };

/** If a safety classifier declines, these models can be answered by another one. Claude Haiku 5.5 has no such fallback: a refusal ends the run by name. */
const fallbackFor = (model) => (/^claude-haiku-/.test(model) ? {} : { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' });

export function claudeProvider({ model, effort, maxTokens, timeoutMs, client = null, sdkOptions = {}, loadSdk = () => import('@anthropic-ai/sdk') }) {
  let sdk = client;
  return {
    kind: 'model', name: `Claude (${model})`, model,
    async ready() { if (sdk) return true; try { const { default: Anthropic } = await loadSdk(); sdk = new Anthropic({ ...sdkOptions, maxRetries: 0, timeout: timeoutMs }); return true; } catch { return false; } },
    /** Free: asks the Models API whether this credential can use the model. No tokens, no cost. */
    async check() {
      if (!await this.ready()) throw new ProviderError('sdk-missing', 'The model client is not installed on this server.');
      try { const m = await sdk.models.retrieve(model); return { model: m.id, name: m.display_name ?? null }; } catch (e) { throw problem(e); }
    },
    async complete({ system, tools, messages, signal }) {
      if (!await this.ready()) throw new ProviderError('sdk-missing', 'The model client is not installed on this server.');
      let r;
      try {
        r = await sdk.beta.messages.create({
          model, max_tokens: maxTokens, system, tools, messages, output_config: { effort }, cache_control: { type: 'ephemeral' },
          ...fallbackFor(model), // the answer names the model that wrote it
        }, { signal });
      } catch (e) { throw problem(e); } // the original may quote the request
      const u = r.usage ?? {}, tries = u.iterations?.length ? u.iterations : [u], sum = (k) => tries.reduce((n, x) => n + (x[k] ?? 0), 0);
      return { content: r.content, stop: r.stop_reason, model: r.model, usage: { model: r.model, inputTokens: sum('input_tokens') + sum('cache_creation_input_tokens') + sum('cache_read_input_tokens'), outputTokens: sum('output_tokens'), cacheReadTokens: sum('cache_read_input_tokens'), costUsd: costOf(u, r.model) } };
    },
  };
}
