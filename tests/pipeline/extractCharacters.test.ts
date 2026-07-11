import { describe, it, expect, vi, beforeEach } from 'vitest';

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

import { extractCharactersForBook } from '../../pipeline/extractCharacters';

beforeEach(() => {
  createMock.mockReset();
});

describe('extractCharactersForBook', () => {
  it('runs a cast pass over the full book before the per-chunk description pass', async () => {
    createMock
      .mockResolvedValueOnce({ choices: [{ message: { content: '["Dr. Jekyll"]' } }] }) // cast pass
      .mockResolvedValueOnce({ choices: [{ message: { content: '[{"name": "Dr. Jekyll", "description": "A physician hiding something from his oldest friends."}]' } }] })
      .mockResolvedValueOnce({ choices: [{ message: { content: '[]' } }] });

    const chunks = [
      { id: 'c1', orderIndex: 0, text: 'Dr. Jekyll walked into the room.' },
      { id: 'c2', orderIndex: 1, text: 'He sat down at his desk.' },
    ];
    const inserted: any[] = [];
    const mockInsertCharacter = vi.fn(async (row) => { inserted.push(row); return { id: `char-${inserted.length}` }; });

    await extractCharactersForBook('book-1', chunks, { insertCharacter: mockInsertCharacter });

    expect(createMock).toHaveBeenCalledTimes(3);

    const castPassPrompt = createMock.mock.calls[0][0].messages[0].content;
    expect(castPassPrompt).toContain('Dr. Jekyll walked into the room.\n\nHe sat down at his desk.');

    const firstChunkPrompt = createMock.mock.calls[1][0].messages[0].content;
    expect(firstChunkPrompt).toContain('["Dr. Jekyll"]');
    expect(firstChunkPrompt).toContain('Text seen so far:\n"""\n\n"""'); // empty on first chunk

    const secondChunkPrompt = createMock.mock.calls[2][0].messages[0].content;
    expect(secondChunkPrompt).toContain('Text seen so far:\n"""\nDr. Jekyll walked into the room.\n"""');

    expect(inserted).toHaveLength(1);
    expect(inserted[0].name).toBe('Dr. Jekyll');
    expect(inserted[0].firstAppearanceChunkId).toBe('c1');
  });

  it('processes chunks in order_index order even if the input array is out of order', async () => {
    createMock
      .mockResolvedValueOnce({ choices: [{ message: { content: '[]' } }] }) // cast pass
      .mockResolvedValueOnce({ choices: [{ message: { content: '[]' } }] })
      .mockResolvedValueOnce({ choices: [{ message: { content: '[]' } }] });

    const chunks = [
      { id: 'c2', orderIndex: 1, text: 'Second.' },
      { id: 'c1', orderIndex: 0, text: 'First.' },
    ];
    const mockInsertCharacter = vi.fn(async () => ({ id: 'char-1' }));

    await extractCharactersForBook('book-1', chunks, { insertCharacter: mockInsertCharacter });

    const firstChunkPrompt = createMock.mock.calls[1][0].messages[0].content;
    expect(firstChunkPrompt).toContain('New passage just read:\n"""\nFirst.\n"""');
    const secondChunkPrompt = createMock.mock.calls[2][0].messages[0].content;
    expect(secondChunkPrompt).toContain('New passage just read:\n"""\nSecond.\n"""');
  });

  it('never inserts the same character twice even if the LLM reports it again in a later chunk', async () => {
    createMock
      .mockResolvedValueOnce({ choices: [{ message: { content: '["Hyde"]' } }] }) // cast pass
      .mockResolvedValueOnce({ choices: [{ message: { content: '[{"name": "Hyde", "description": "Something instinctively repellent about him."}]' } }] })
      .mockResolvedValueOnce({ choices: [{ message: { content: '[{"name": "Hyde", "description": "A different description the model incorrectly repeats."}]' } }] });

    const chunks = [
      { id: 'c1', orderIndex: 0, text: 'Hyde appeared.' },
      { id: 'c2', orderIndex: 1, text: 'Hyde appeared again.' },
    ];
    const inserted: any[] = [];
    const mockInsertCharacter = vi.fn(async (row) => { inserted.push(row); return { id: `char-${inserted.length}` }; });

    await extractCharactersForBook('book-1', chunks, { insertCharacter: mockInsertCharacter });

    expect(inserted).toHaveLength(1);
    expect(inserted[0].firstAppearanceChunkId).toBe('c1');
  });
});
