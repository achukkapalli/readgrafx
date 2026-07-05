import { describe, it, expect, vi } from 'vitest';
import { abridgeChapter } from '../../pipeline/abridge';

vi.mock('groq-sdk', () => {
  class MockGroq {
    chat = {
      completions: {
        create: vi.fn().mockResolvedValue({ choices: [{ message: { content: 'Condensed chapter text.' } }] }),
      },
    };
  }
  return { __esModule: true, default: MockGroq };
});

describe('abridgeChapter', () => {
  it('returns condensed text from the model response', async () => {
    const result = await abridgeChapter('A very long original chapter of text...', 0.5);
    expect(result).toBe('Condensed chapter text.');
  });
});
