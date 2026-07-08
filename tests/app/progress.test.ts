import { describe, it, expect, vi } from 'vitest';

const upsertMock = vi.fn().mockResolvedValue({ error: null });

function makeSupabaseMock(chunkBookId: string | null) {
  return {
    auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'user-1' } } }) },
    from: vi.fn((table: string) => {
      if (table === 'chunks') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: chunkBookId ? { book_id: chunkBookId } : null }),
            }),
          }),
        };
      }
      return { upsert: upsertMock };
    }),
  };
}

vi.mock('@/lib/supabase/server', () => ({
  getSupabaseServerClient: vi.fn(),
}));

import { getSupabaseServerClient } from '@/lib/supabase/server';
import { POST } from '../../app/api/progress/route';

describe('POST /api/progress', () => {
  it('upserts reading progress when the chunk belongs to the given book', async () => {
    vi.mocked(getSupabaseServerClient).mockResolvedValue(makeSupabaseMock('book-1') as any);
    const req = new Request('http://localhost/api/progress', { method: 'POST', body: JSON.stringify({ bookId: 'book-1', chunkId: 'chunk-5' }) });
    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(upsertMock).toHaveBeenCalled();
  });

  it('rejects a chunkId that belongs to a different book than bookId', async () => {
    upsertMock.mockClear();
    vi.mocked(getSupabaseServerClient).mockResolvedValue(makeSupabaseMock('some-other-book') as any);
    const req = new Request('http://localhost/api/progress', { method: 'POST', body: JSON.stringify({ bookId: 'book-1', chunkId: 'chunk-from-other-book' }) });
    const res = await POST(req);
    expect(res.status).toBe(400);
    expect(upsertMock).not.toHaveBeenCalled();
  });

  it('rejects a chunkId that does not exist', async () => {
    upsertMock.mockClear();
    vi.mocked(getSupabaseServerClient).mockResolvedValue(makeSupabaseMock(null) as any);
    const req = new Request('http://localhost/api/progress', { method: 'POST', body: JSON.stringify({ bookId: 'book-1', chunkId: 'nonexistent' }) });
    const res = await POST(req);
    expect(res.status).toBe(400);
    expect(upsertMock).not.toHaveBeenCalled();
  });
});
