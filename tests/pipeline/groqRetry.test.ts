import { describe, it, expect, vi } from 'vitest';
import { createChatCompletionWithRetry, createJsonChatCompletion } from '../../pipeline/lib/groqRetry';

function makeError(status: number, retryAfter?: string) {
  const err = new Error(`status ${status}`) as Error & { status: number; headers?: Headers };
  err.status = status;
  if (retryAfter !== undefined) err.headers = new Headers({ 'retry-after': retryAfter });
  return err;
}

describe('createChatCompletionWithRetry', () => {
  it('retries on 503 and returns the eventual success', async () => {
    vi.useFakeTimers();
    const create = vi
      .fn()
      .mockRejectedValueOnce(makeError(503, '0'))
      .mockResolvedValueOnce({ choices: [{ message: { content: 'ok' } }] });
    const groq = { chat: { completions: { create } } } as any;

    const promise = createChatCompletionWithRetry(groq, { model: 'x', messages: [] } as any);
    await vi.runAllTimersAsync();
    const result: any = await promise;

    expect(create).toHaveBeenCalledTimes(2);
    expect(result.choices[0].message.content).toBe('ok');
    vi.useRealTimers();
  });

  it('does not retry non-retryable errors', async () => {
    const err = makeError(400);
    const create = vi.fn().mockRejectedValueOnce(err);
    const groq = { chat: { completions: { create } } } as any;

    await expect(createChatCompletionWithRetry(groq, { model: 'x', messages: [] } as any)).rejects.toBe(err);
    expect(create).toHaveBeenCalledTimes(1);
  });

  it('gives up after maxRetries and throws the last error', async () => {
    vi.useFakeTimers();
    const err = makeError(503, '0');
    const create = vi.fn().mockRejectedValue(err);
    const groq = { chat: { completions: { create } } } as any;

    const promise = createChatCompletionWithRetry(groq, { model: 'x', messages: [] } as any, 2);
    const assertion = expect(promise).rejects.toBe(err);
    await vi.runAllTimersAsync();
    await assertion;

    expect(create).toHaveBeenCalledTimes(3); // initial attempt + 2 retries
    vi.useRealTimers();
  });
});

describe('createJsonChatCompletion', () => {
  it('re-issues the call when the model returns unparseable prose instead of JSON', async () => {
    const create = vi
      .fn()
      .mockResolvedValueOnce({ choices: [{ message: { content: 'Since John is nice, here is my answer.' } }] })
      .mockResolvedValueOnce({ choices: [{ message: { content: '[{"name":"John"}]' } }] });
    const groq = { chat: { completions: { create } } } as any;

    const result = await createJsonChatCompletion<{ name: string }[]>(groq, { model: 'x', messages: [] } as any);

    expect(create).toHaveBeenCalledTimes(2);
    expect(result).toEqual([{ name: 'John' }]);
  });

  it('throws the last parse error after maxAttempts of unparseable responses', async () => {
    const create = vi.fn().mockResolvedValue({ choices: [{ message: { content: 'not json' } }] });
    const groq = { chat: { completions: { create } } } as any;

    await expect(createJsonChatCompletion(groq, { model: 'x', messages: [] } as any, 2)).rejects.toThrow();
    expect(create).toHaveBeenCalledTimes(2);
  });
});
