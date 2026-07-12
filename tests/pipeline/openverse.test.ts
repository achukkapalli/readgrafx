// tests/pipeline/openverse.test.ts
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { searchOpenverse } from '../../pipeline/lib/openverse';

beforeEach(() => {
  vi.restoreAllMocks();
});

describe('searchOpenverse', () => {
  it('returns the first result with a creator-attributed credit string', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ results: [{ url: 'https://example.com/image.jpg', creator: 'Jane Doe', license: 'cc0' }] }),
    }) as any;

    const result = await searchOpenverse('The Yellow Wallpaper book cover');

    expect(result).toEqual({ url: 'https://example.com/image.jpg', credit: 'Jane Doe (cc0)' });
    const calledUrl = (global.fetch as any).mock.calls[0][0] as string;
    expect(calledUrl).toContain('license=cc0%2Cpdm');
  });

  it('returns null when there are no results', async () => {
    global.fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ results: [] }) }) as any;
    const result = await searchOpenverse('a query with no matches');
    expect(result).toBeNull();
  });

  it('returns null when the request fails', async () => {
    global.fetch = vi.fn().mockResolvedValue({ ok: false }) as any;
    const result = await searchOpenverse('any query');
    expect(result).toBeNull();
  });

  it('returns null when fetch throws a network error', async () => {
    global.fetch = vi.fn().mockRejectedValue(new Error('network error')) as any;
    const result = await searchOpenverse('any query');
    expect(result).toBeNull();
  });
});
