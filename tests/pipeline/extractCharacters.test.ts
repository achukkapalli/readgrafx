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

  it('bounds the per-chunk context to the last 20 chunks instead of the full accumulated book', async () => {
    createMock.mockResolvedValue({ choices: [{ message: { content: '[]' } }] }); // cast pass + all 25 chunk calls

    const chunks = Array.from({ length: 25 }, (_, i) => ({
      id: `c${i + 1}`,
      orderIndex: i,
      text: `Chunk-${i + 1}-marker.`,
    }));
    const mockInsertCharacter = vi.fn(async () => ({ id: 'char-1' }));

    await extractCharactersForBook('book-1', chunks, { insertCharacter: mockInsertCharacter });

    // 26 total calls: 1 cast pass + 25 chunks. The last call (chunk 25's prompt) is index 25.
    const lastChunkPrompt = createMock.mock.calls[25][0].messages[0].content;
    expect(lastChunkPrompt).not.toContain('Chunk-1-marker.'); // outside the 20-chunk window, dropped
    expect(lastChunkPrompt).not.toContain('Chunk-4-marker.'); // also outside the window
    expect(lastChunkPrompt).toContain('Chunk-5-marker.'); // oldest chunk still inside the window
    expect(lastChunkPrompt).toContain('Chunk-24-marker.'); // most recent chunk before this one
  });

  it('does not insert a character with an empty description, and retries it on a later chunk', async () => {
    createMock
      .mockResolvedValueOnce({ choices: [{ message: { content: '["Poole"]' } }] }) // cast pass
      .mockResolvedValueOnce({ choices: [{ message: { content: '[{"name": "Poole", "description": ""}]' } }] }) // chunk 1: empty description, no real textual basis
      .mockResolvedValueOnce({ choices: [{ message: { content: '[{"name": "Poole", "description": "The butler whose quiet loyalty to Dr. Jekyll is about to be tested."}]' } }] }); // chunk 2: real description

    const chunks = [
      { id: 'c1', orderIndex: 0, text: 'Something unrelated happens.' },
      { id: 'c2', orderIndex: 1, text: 'Poole opens the door.' },
    ];
    const inserted: any[] = [];
    const mockInsertCharacter = vi.fn(async (row) => { inserted.push(row); return { id: `char-${inserted.length}` }; });

    await extractCharactersForBook('book-1', chunks, { insertCharacter: mockInsertCharacter });

    expect(inserted).toHaveLength(1);
    expect(inserted[0].firstAppearanceChunkId).toBe('c2');
    expect(inserted[0].description).toBe('The butler whose quiet loyalty to Dr. Jekyll is about to be tested.');
  });
});
