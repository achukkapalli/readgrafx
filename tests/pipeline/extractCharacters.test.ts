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

createMock
  .mockResolvedValueOnce({
    choices: [{ message: { content: '[{"name": "Dr. Jekyll", "description": "A tall, well-groomed gentleman in his fifties."}]' } }],
  })
  .mockResolvedValueOnce({ choices: [{ message: { content: '[]' } }] });

import { extractCharactersForBook } from '../../pipeline/extractCharacters';

describe('extractCharactersForBook', () => {
  it('processes chunks strictly in order, accumulating text-so-far', async () => {
    const chunks = [
      { id: 'c1', orderIndex: 0, text: 'Dr. Jekyll walked into the room.' },
      { id: 'c2', orderIndex: 1, text: 'He sat down at his desk.' },
    ];
    const inserted: any[] = [];
    const mockInsertCharacter = vi.fn(async (row) => { inserted.push(row); return { id: `char-${inserted.length}` }; });

    await extractCharactersForBook('book-1', chunks, { insertCharacter: mockInsertCharacter });

    expect(createMock).toHaveBeenCalledTimes(2);
    const firstCallPrompt = createMock.mock.calls[0][0].messages[0].content;
    expect(firstCallPrompt).toContain('Text seen so far:\n"""\n\n"""'); // empty on first chunk
    const secondCallPrompt = createMock.mock.calls[1][0].messages[0].content;
    expect(secondCallPrompt).toContain('Text seen so far:\n"""\nDr. Jekyll walked into the room.\n"""'); // accumulated after first chunk only
    expect(inserted).toHaveLength(1);
    expect(inserted[0].name).toBe('Dr. Jekyll');
    expect(inserted[0].firstAppearanceChunkId).toBe('c1');
  });

  it('processes chunks in order_index order even if the input array is out of order', async () => {
    createMock.mockReset();
    createMock
      .mockResolvedValueOnce({ choices: [{ message: { content: '[]' } }] })
      .mockResolvedValueOnce({ choices: [{ message: { content: '[]' } }] });

    const chunks = [
      { id: 'c2', orderIndex: 1, text: 'Second.' },
      { id: 'c1', orderIndex: 0, text: 'First.' },
    ];
    const mockInsertCharacter = vi.fn(async () => ({ id: 'char-1' }));

    await extractCharactersForBook('book-1', chunks, { insertCharacter: mockInsertCharacter });

    const firstCallPrompt = createMock.mock.calls[0][0].messages[0].content;
    expect(firstCallPrompt).toContain('New passage just read:\n"""\nFirst.\n"""');
    const secondCallPrompt = createMock.mock.calls[1][0].messages[0].content;
    expect(secondCallPrompt).toContain('New passage just read:\n"""\nSecond.\n"""');
  });
});
