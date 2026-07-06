import type Groq from 'groq-sdk';
import type { ChatCompletion, ChatCompletionCreateParamsNonStreaming } from 'groq-sdk/resources/chat/completions';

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
