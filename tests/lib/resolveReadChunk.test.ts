import { describe, it, expect, vi } from 'vitest';
import { resolveReadChunkId } from '../../lib/resolveReadChunk';

function makeQueryChain(result: unknown) {
  const chain: any = {
    eq: () => chain,
    order: () => chain,
    limit: () => chain,
    maybeSingle: async () => ({ data: result }),
  };
  return chain;
}

function makeSupabase(byTable: Record<string, unknown>, user: { id: string } | null) {
  return {
    auth: { getUser: vi.fn().mockResolvedValue({ data: { user } }) },
    from: vi.fn((table: string) => ({
      select: () => makeQueryChain(byTable[table] ?? null),
    })),
  } as any;
}

describe('resolveReadChunkId', () => {
  it('returns isResume: true with the chapter of the resumed chunk when an authenticated user has existing reading_progress', async () => {
    const supabase = makeSupabase(
      { reading_progress: { last_chunk_id: 'chunk-resume' }, chunks: { chapter: 3 } },
      { id: 'user-1' }
    );

    const result = await resolveReadChunkId(supabase, 'book-1');
    expect(result).toEqual({ chunkId: 'chunk-resume', chapter: 3, isResume: true });
  });

  it('returns isResume: false and the first chunk with its chapter when there is no progress row', async () => {
    const supabase = makeSupabase({ chunks: { id: 'chunk-first', chapter: 1 } }, { id: 'user-1' });

    const result = await resolveReadChunkId(supabase, 'book-1');
    expect(result).toEqual({ chunkId: 'chunk-first', chapter: 1, isResume: false });
  });

  it('returns isResume: false and the first chunk for an unauthenticated visitor', async () => {
    const supabase = makeSupabase({ chunks: { id: 'chunk-first', chapter: 1 } }, null);

    const result = await resolveReadChunkId(supabase, 'book-1');
    expect(result).toEqual({ chunkId: 'chunk-first', chapter: 1, isResume: false });
  });

  it('returns null when the book has no chunks at all', async () => {
    const supabase = makeSupabase({}, null);

    const result = await resolveReadChunkId(supabase, 'book-1');
    expect(result).toBeNull();
  });
});
