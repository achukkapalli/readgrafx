import { describe, it, expect } from 'vitest';
import { chunkChapter } from '../../pipeline/chunk';

describe('chunkChapter', () => {
  it('splits on paragraph boundaries', () => {
    const text = 'First paragraph.\n\nSecond paragraph.\n\nThird paragraph.';
    const chunks = chunkChapter(text);
    expect(chunks).toEqual(['First paragraph.', 'Second paragraph.', 'Third paragraph.']);
  });

  it('drops empty fragments', () => {
    const text = 'One.\n\n\n\nTwo.';
    const chunks = chunkChapter(text);
    expect(chunks).toEqual(['One.', 'Two.']);
  });
});
