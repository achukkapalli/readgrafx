import { describe, it, expect, vi } from 'vitest';
import { GET } from '../../app/api/characters/route';

const mockProgress = { data: { last_chunk_id: 'chunk-2' } };
const mockChunkOrder = { data: { order_index: 1 } };

const lteSpy = vi.fn();

function makeQueryChain(table: string) {
  const result = table === 'chunks' ? mockChunkOrder : table === 'reading_progress' ? mockProgress : { data: null };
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
    const req = new Request('http://localhost/api/characters?bookId=book-1&upToChunk=chunk-999-spoiler');
    const res = await GET(req);
    expect(res.status).toBe(200);
  });

  it('gates strictly on the server-derived order_index from reading_progress, never the query string', async () => {
    lteSpy.mockClear();
    const req = new Request('http://localhost/api/characters?bookId=book-1&upToChunk=chunk-999-spoiler');
    await GET(req);

    expect(lteSpy).toHaveBeenCalled();
    for (const call of lteSpy.mock.calls) {
      expect(call[1]).toBe(mockChunkOrder.data.order_index); // server-derived (1), never "chunk-999-spoiler"
    }
  });
});
