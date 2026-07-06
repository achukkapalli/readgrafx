import type Groq from 'groq-sdk';
import type { ChatCompletion, ChatCompletionCreateParamsNonStreaming } from 'groq-sdk/resources/chat/completions';
import { parseJsonResponse } from './parseJsonResponse';

const RETRYABLE_STATUSES = new Set([429, 503]);

/**
 * Groq occasionally returns 429 (rate limit) or 503 ("currently over
 * capacity... back off exponentially" -- their own wording) for reasons
 * unrelated to our request being malformed. Retries with backoff, honoring
 * the `retry-after` header when present.
 */
export async function createChatCompletionWithRetry(
  groq: Groq,
  params: ChatCompletionCreateParamsNonStreaming,
  maxRetries = 4
): Promise<ChatCompletion> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await groq.chat.completions.create(params);
    } catch (err) {
      const status = (err as { status?: number }).status;
      if (!status || !RETRYABLE_STATUSES.has(status) || attempt >= maxRetries) throw err;

      const retryAfterHeader = (err as { headers?: Headers }).headers?.get?.('retry-after');
      const retryAfterSeconds = retryAfterHeader ? Number(retryAfterHeader) : 2 ** attempt;
      await new Promise(resolve => setTimeout(resolve, retryAfterSeconds * 1000));
    }
  }
}

/**
 * meta-llama/llama-4-scout-17b-16e-instruct doesn't support Groq's strict
 * Structured Outputs (only openai/gpt-oss-20b and -120b do), so a
 * "respond as JSON only" prompt instruction is a best-effort request, not a
 * guarantee -- observed live returning both markdown-fenced JSON and, once,
 * plain prose with no JSON at all. Re-issues the call (fresh sample) if the
 * content doesn't parse, on top of createChatCompletionWithRetry's HTTP-level
 * retries.
 */
export async function createJsonChatCompletion<T>(
  groq: Groq,
  params: ChatCompletionCreateParamsNonStreaming,
  maxAttempts = 3
): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const completion = await createChatCompletionWithRetry(groq, params);
    const content = completion.choices[0]?.message?.content;
    if (!content) {
      lastErr = new Error('Unexpected empty response from Groq call');
      continue;
    }
    try {
      return parseJsonResponse<T>(content);
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr;
}
