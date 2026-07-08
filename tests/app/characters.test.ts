import { describe, it, expect, vi } from 'vitest';
import { GET } from '../../app/api/characters/route';

const mockProgress = { data: { last_chunk_id: 'chunk-2' } };
const mockChunkOrder = { data: { book_id: 'book-1', order_index: 1 } };

let currentChunkResult: { data: unknown } = mockChunkOrder;
const lteSpy = vi.fn();

function makeQueryChain(table: string) {
  const result = table === 'chunks' ? currentChunkResult : table === 'reading_progress' ? mockProgress : { data: null };
  const chain: any = {
    eq: () => chain,
    lte: (column: string, value: unknown) => {
      lteSpy(column, value);
      return chain;
    },
    order: () => chain,
    limit: () => Promise.resolve(result),
    single: async () => result,
    maybeSingle: async () => result,
    then: (resolve: (value: unknown) => void) => resolve(result),
  };
  return chain;
}

vi.mock('@/lib/supabase/server', () => ({
  getSupabaseServerClient: vi.fn().mockResolvedValue({
    auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'user-1' } } }) },
    from: vi.fn((table: string) => ({
      select: () => makeQueryChain(table),
    })),
  }),
}));

describe('GET /api/characters', () => {
  it('ignores any client-supplied position and uses server-side reading_progress', async () => {
    currentChunkResult = mockChunkOrder;
    const req = new Request('http://localhost/api/characters?bookId=book-1&upToChunk=chunk-999-spoiler');
    const res = await GET(req);
    expect(res.status).toBe(200);
  });

  it('gates strictly on the server-derived order_index from reading_progress, never the query string', async () => {
    currentChunkResult = mockChunkOrder;
    lteSpy.mockClear();
    const req = new Request('http://localhost/api/characters?bookId=book-1&upToChunk=chunk-999-spoiler');
    await GET(req);

    expect(lteSpy).toHaveBeenCalled();
    for (const call of lteSpy.mock.calls) {
      expect(call[1]).toBe(mockChunkOrder.data.order_index); // server-derived (1), never "chunk-999-spoiler"
    }
  });

  it('does not trust a reading_progress chunk that belongs to a different book (cross-book leak guard)', async () => {
    // reading_progress.last_chunk_id has no DB constraint tying it to reading_progress.book_id,
    // and the /api/progress write path is a separate trust boundary -- this route must not
    // assume last_chunk_id's order_index is safe to use just because a progress row exists.
    currentChunkResult = { data: { book_id: 'some-other-book', order_index: 999 } };
    lteSpy.mockClear();
    const req = new Request('http://localhost/api/characters?bookId=book-1');
    const res = await GET(req);
    const body = await res.json();

    expect(body.characters).toEqual([]);
    expect(lteSpy).not.toHaveBeenCalled(); // must bail out before ever querying characters
  });
});
