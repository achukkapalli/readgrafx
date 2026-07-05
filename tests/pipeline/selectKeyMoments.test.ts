import { describe, it, expect, vi } from 'vitest';

vi.mock('groq-sdk', () => {
  class MockGroq {
    chat = {
      completions: {
        create: vi.fn().mockResolvedValue({
          choices: [{ message: { content: '[{"orderIndex": 2, "justification": "The transformation scene is the chapter climax."}]' } }],
        }),
      },
    };
  }
  return { __esModule: true, default: MockGroq };
});

import { selectKeyMoments } from '../../pipeline/selectKeyMoments';

describe('selectKeyMoments', () => {
  it('parses model JSON into moment objects', async () => {
    const chunks = [
      { id: 'c1', orderIndex: 0, text: 'Setup.' },
      { id: 'c2', orderIndex: 1, text: 'Rising action.' },
      { id: 'c3', orderIndex: 2, text: 'The transformation happens.' },
    ];
    const moments = await selectKeyMoments(chunks);
    expect(moments).toEqual([{ chunkId: 'c3', justification: 'The transformation scene is the chapter climax.' }]);
  });
});
