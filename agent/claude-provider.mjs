// Claude through the official Anthropic SDK. Server only: the credential stays in this process and is never logged or returned.
// The SDK is loaded on first use, so everything else works without it. Any other provider needs the same two things:
// { kind: 'model', name, complete({ system, tools, messages, signal }) -> { content, stop, usage, model } }.
import { costOf } from './pricing.mjs';

export class ProviderError extends Error { constructor(code, message) { super(message); this.code = code; } }
const PROBLEM = { 400: ['bad-request', 'The model service rejected the request.'], 401: ['credential', 'The model credential was not accepted.'], 403: ['credential', 'The model credential has no permission for this.'], 404: ['model', 'This model is not available to the credential.'], 429: ['busy', 'The model service is rate limited right now.'], 529: ['busy', 'The model service is overloaded right now.'] };

/** If a safety classifier declines, these models can be answered by another one. Claude Haiku 5.5 has no such fallback: a refusal ends the run by name. */
const fallbackFor = (model) => (/^claude-haiku-/.test(model) ? {} : { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' });

export function claudeProvider({ model, effort, maxTokens, timeoutMs, client = null, sdkOptions = {}, loadSdk = () => import('@anthropic-ai/sdk') }) {
  let sdk = client;
  return {
    kind: 'model', name: `Claude (${model})`, model,
    async ready() { if (sdk) return true; try { const { default: Anthropic } = await loadSdk(); sdk = new Anthropic({ ...sdkOptions, maxRetries: 0, timeout: timeoutMs }); return true; } catch { return false; } },
    async complete({ system, tools, messages, signal }) {
      if (!await this.ready()) throw new ProviderError('sdk-missing', 'The model client is not installed on this server.');
      let r;
      try {
        r = await sdk.beta.messages.create({
          model, max_tokens: maxTokens, system, tools, messages, output_config: { effort }, cache_control: { type: 'ephemeral' },
          ...fallbackFor(model), // the answer names the model that wrote it
        }, { signal });
      } catch (e) { const [code, text] = PROBLEM[e?.status] ?? ['unavailable', 'The model service did not answer.']; throw new ProviderError(code, text); } // the original may quote the request
      const u = r.usage ?? {}, tries = u.iterations?.length ? u.iterations : [u], sum = (k) => tries.reduce((n, x) => n + (x[k] ?? 0), 0);
      return { content: r.content, stop: r.stop_reason, model: r.model, usage: { model: r.model, inputTokens: sum('input_tokens') + sum('cache_creation_input_tokens') + sum('cache_read_input_tokens'), outputTokens: sum('output_tokens'), cacheReadTokens: sum('cache_read_input_tokens'), costUsd: costOf(u, r.model) } };
    },
  };
}
