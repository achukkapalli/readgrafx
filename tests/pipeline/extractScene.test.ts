import { describe, it, expect, vi } from 'vitest';

vi.mock('groq-sdk', () => {
  class MockGroq {
    chat = {
      completions: {
        create: vi.fn().mockResolvedValue({
          choices: [{ message: { content: '{"setting":"a dim laboratory","charactersPresent":["Dr. Jekyll"],"mood":"tense","keyVisualAction":"drinking the potion","lighting":"candlelight"}' } }],
        }),
      },
    };
  }
  return { __esModule: true, default: MockGroq };
});

import { extractScene } from '../../pipeline/extractScene';

describe('extractScene', () => {
  it('parses scene JSON from the model', async () => {
    const scene = await extractScene('He drank the potion.', 'Earlier in the chapter...', [{ name: 'Dr. Jekyll', description: 'tall gentleman' }]);
    expect(scene.setting).toBe('a dim laboratory');
    expect(scene.charactersPresent).toEqual(['Dr. Jekyll']);
  });
});
