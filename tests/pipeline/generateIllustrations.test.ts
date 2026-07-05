import { describe, it, expect } from 'vitest';
import { assembleImagePrompt } from '../../pipeline/generateIllustrations';

describe('assembleImagePrompt', () => {
  it('combines scene, character descriptions, and art style into one prompt', () => {
    const prompt = assembleImagePrompt(
      { setting: 'a dim laboratory', charactersPresent: ['Dr. Jekyll'], mood: 'tense', keyVisualAction: 'drinking the potion', lighting: 'candlelight' },
      [{ name: 'Dr. Jekyll', description: 'a tall, well-groomed gentleman in his fifties' }],
      'painterly watercolor illustration'
    );
    expect(prompt).toContain('painterly watercolor illustration');
    expect(prompt).toContain('dim laboratory');
    expect(prompt).toContain('tall, well-groomed gentleman');
  });
});
