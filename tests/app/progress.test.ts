import { describe, it, expect, vi } from 'vitest';
import { POST } from '../../app/api/progress/route';

vi.mock('@/lib/supabase/server', () => ({
  getSupabaseServerClient: vi.fn().mockResolvedValue({
    auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'user-1' } } }) },
    from: vi.fn().mockReturnValue({ upsert: vi.fn().mockResolvedValue({ error: null }) }),
  }),
}));

describe('POST /api/progress', () => {
  it('upserts reading progress for the authenticated user', async () => {
    const req = new Request('http://localhost/api/progress', { method: 'POST', body: JSON.stringify({ bookId: 'book-1', chunkId: 'chunk-5' }) });
    const res = await POST(req);
    expect(res.status).toBe(200);
  });
});
