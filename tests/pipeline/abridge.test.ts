import { describe, it, expect, vi } from 'vitest';

const { createMock } = vi.hoisted(() => ({ createMock: vi.fn() }));

vi.mock('groq-sdk', () => {
  class MockGroq {
    chat = {
      completions: {
        create: createMock,
      },
    };
  }
  return { __esModule: true, default: MockGroq };
});

import { abridgeChapter } from '../../pipeline/abridge';

describe('abridgeChapter', () => {
  it('returns condensed text from the model response', async () => {
    createMock.mockReset();
    createMock.mockResolvedValueOnce({ choices: [{ message: { content: 'Condensed chapter text.' } }] });
    const result = await abridgeChapter('A very long original chapter of text...', 0.5);
    expect(result).toBe('Condensed chapter text.');
    expect(createMock).toHaveBeenCalledTimes(1);
  });

  it('splits a chapter too large for one call into multiple calls and concatenates the results', async () => {
    createMock.mockReset();
    createMock
      .mockResolvedValueOnce({ choices: [{ message: { content: 'First half condensed.' } }] })
      .mockResolvedValueOnce({ choices: [{ message: { content: 'Second half condensed.' } }] });

    // Two paragraphs, each individually under the per-call budget but combined over it.
    const paragraph = 'Word '.repeat(4200); // ~21000 chars, over the 20000-char per-call budget
    const oversizedChapter = `${paragraph}\n\n${paragraph}`;

    const result = await abridgeChapter(oversizedChapter, 0.5);

    expect(createMock).toHaveBeenCalledTimes(2);
    expect(result).toBe('First half condensed.\n\nSecond half condensed.');
  });
});
