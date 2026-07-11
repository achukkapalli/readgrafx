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

describe('resolveReadChunkId', () => {
  it('returns isResume: true when an authenticated user has existing reading_progress', async () => {
    const supabase = {
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'user-1' } } }) },
      from: vi.fn((table: string) => ({
        select: () => makeQueryChain(table === 'reading_progress' ? { last_chunk_id: 'chunk-resume' } : null),
      })),
    } as any;

    const result = await resolveReadChunkId(supabase, 'book-1');
    expect(result).toEqual({ chunkId: 'chunk-resume', isResume: true });
  });

  it('returns isResume: false and the first chunk when there is no progress row', async () => {
    const supabase = {
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'user-1' } } }) },
      from: vi.fn((table: string) => ({
        select: () => makeQueryChain(table === 'chunks' ? { id: 'chunk-first' } : null),
      })),
    } as any;

    const result = await resolveReadChunkId(supabase, 'book-1');
    expect(result).toEqual({ chunkId: 'chunk-first', isResume: false });
  });

  it('returns isResume: false and the first chunk for an unauthenticated visitor', async () => {
    const supabase = {
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: null } }) },
      from: vi.fn((table: string) => ({
        select: () => makeQueryChain(table === 'chunks' ? { id: 'chunk-first' } : null),
      })),
    } as any;

    const result = await resolveReadChunkId(supabase, 'book-1');
    expect(result).toEqual({ chunkId: 'chunk-first', isResume: false });
  });

  it('returns null when the book has no chunks at all', async () => {
    const supabase = {
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: null } }) },
      from: vi.fn(() => ({ select: () => makeQueryChain(null) })),
    } as any;

    const result = await resolveReadChunkId(supabase, 'book-1');
    expect(result).toBeNull();
  });
});
