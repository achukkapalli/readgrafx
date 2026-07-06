import { describe, it, expect, vi } from 'vitest';
import { GET } from '../../app/api/illustrations/[chunkId]/route';

vi.mock('@/lib/supabase/server', () => ({
  getSupabaseServerClient: vi.fn().mockResolvedValue({
    from: vi.fn().mockReturnValue({
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          maybeSingle: vi.fn().mockResolvedValue({ data: { image_url: 'https://example.com/img.png' } }),
        }),
      }),
    }),
  }),
}));

describe('GET /api/illustrations/:chunkId', () => {
  it('returns the image url for a chunk with an illustration', async () => {
    const res = await GET(new Request('http://localhost'), { params: Promise.resolve({ chunkId: 'chunk-1' }) });
    const body = await res.json();
    expect(body.imageUrl).toBe('https://example.com/img.png');
  });
});
