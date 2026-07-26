// tests/pipeline/openverse.test.ts
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  searchOpenverse,
  looksLikeNamedRealPerson,
  looksLikeUnclearFace,
  looksLikeMultiplePeople,
  looksLikeIconOrVector,
} from '../../pipeline/lib/openverse';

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
    expect(calledUrl).toContain('page_size=1');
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

  it('requests a larger candidate pool and skips already-used URLs when excludeUrls is set', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        results: [
          { url: 'https://example.com/used.jpg', creator: 'A', license: 'cc0' },
          { url: 'https://example.com/fresh.jpg', creator: 'B', license: 'cc0' },
        ],
      }),
    }) as any;

    const result = await searchOpenverse('gentleman portrait', { excludeUrls: new Set(['https://example.com/used.jpg']) });

    expect(result).toEqual({ url: 'https://example.com/fresh.jpg', credit: 'B (cc0)' });
    const calledUrl = (global.fetch as any).mock.calls[0][0] as string;
    expect(calledUrl).toContain('page_size=20');
  });

  it('under strictCharacterFilter, skips named people, icons/vectors, multi-person and unclear-face candidates', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        results: [
          { url: 'https://example.com/lincoln.jpg', title: 'Abraham Lincoln drawing clipart, U.S', creator: null, license: 'cc0' },
          { url: 'https://svgsilh.com/icon.png', title: 'misai', creator: null, license: 'cc0' },
          { url: 'https://example.com/group.jpg', title: '[Boston Lawyers or Clergymen (?)]', creator: null, license: 'cc0' },
          { url: 'https://example.com/bust.jpg', title: 'Marble bust of a Gentleman', creator: null, license: 'cc0' },
          { url: 'https://example.com/anon.jpg', title: 'Portrait of a Gentleman', creator: 'Unknown', license: 'cc0' },
        ],
      }),
    }) as any;

    const result = await searchOpenverse('gentleman portrait', { strictCharacterFilter: true });

    expect(result).toEqual({ url: 'https://example.com/anon.jpg', credit: 'Unknown (cc0)' });
  });

  it('returns null when every candidate is excluded or fails the strict character filter', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        results: [{ url: 'https://example.com/lincoln.jpg', title: 'Abraham Lincoln drawing clipart, U.S', license: 'cc0' }],
      }),
    }) as any;

    const result = await searchOpenverse('lawyer portrait', { strictCharacterFilter: true });

    expect(result).toBeNull();
  });
});

describe('looksLikeNamedRealPerson', () => {
  it('flags well-known historical figures regardless of phrasing', () => {
    expect(looksLikeNamedRealPerson('Abraham Lincoln drawing clipart, U.S')).toBe(true);
    expect(looksLikeNamedRealPerson('Mahatma Gandhi portrait, famous lawyer')).toBe(true);
  });

  it('flags a bare Title Case name with no generic-sitter qualifier', () => {
    expect(looksLikeNamedRealPerson('Antony Valabrègue (1866) Paul Cézanne')).toBe(true);
    expect(looksLikeNamedRealPerson('David Sears, Jr.')).toBe(true);
  });

  it('flags self-portraits (of any dash style) since the sitter is a specific, often famous, artist', () => {
    expect(looksLikeNamedRealPerson('Self–Portrait (1895) Edvard Munch')).toBe(true);
    expect(looksLikeNamedRealPerson('Self-Portrait')).toBe(true);
    expect(looksLikeNamedRealPerson('Self Portrait as a Young Man')).toBe(true);
  });

  it('flags a title naming specific real people via an "of Name Name" span, even with connecting words', () => {
    expect(looksLikeNamedRealPerson('The Children of Prescott Hall Butler')).toBe(true);
  });

  it('does not flag titles describing an anonymous or uncertain sitter', () => {
    expect(looksLikeNamedRealPerson('Portrait of a Gentleman')).toBe(false);
    expect(looksLikeNamedRealPerson('[Boston Lawyers or Clergymen (?)]')).toBe(false);
    expect(looksLikeNamedRealPerson('Mother Child (1914) drawing high')).toBe(false);
    expect(looksLikeNamedRealPerson('Native American man portrait, vintage')).toBe(false);
  });

  it('does not flag empty or missing titles', () => {
    expect(looksLikeNamedRealPerson(null)).toBe(false);
    expect(looksLikeNamedRealPerson(undefined)).toBe(false);
    expect(looksLikeNamedRealPerson('')).toBe(false);
  });
});

describe('looksLikeUnclearFace', () => {
  it('flags sculptural/relief/coin objects that may not show a clear face', () => {
    expect(looksLikeUnclearFace('Marble bust of a young man')).toBe(true);
    expect(looksLikeUnclearFace('Bronze statuette')).toBe(true);
    expect(looksLikeUnclearFace('Profile portrait medallion')).toBe(true);
  });

  it('does not flag ordinary painted/drawn/photographed portrait titles', () => {
    expect(looksLikeUnclearFace('Portrait of a Gentleman')).toBe(false);
    expect(looksLikeUnclearFace(null)).toBe(false);
  });
});

describe('looksLikeMultiplePeople', () => {
  it('flags plural/group words', () => {
    expect(looksLikeMultiplePeople('[Boston Lawyers or Clergymen (?)]')).toBe(true);
    expect(looksLikeMultiplePeople('Portrait of Two Sisters')).toBe(true);
  });

  it('flags an "X and Y" pairing even without an explicit plural word', () => {
    expect(looksLikeMultiplePeople('Woman and Baby')).toBe(true);
  });

  it('does not flag an ordinary single-sitter title', () => {
    expect(looksLikeMultiplePeople('Portrait of a Gentleman')).toBe(false);
    expect(looksLikeMultiplePeople(null)).toBe(false);
  });
});

describe('looksLikeIconOrVector', () => {
  it('flags known icon/vector domains and file extensions', () => {
    expect(looksLikeIconOrVector('https://svgsilh.com/png/123.png', 'misai')).toBe(true);
    expect(looksLikeIconOrVector('https://example.com/thing.svg', null)).toBe(true);
  });

  it('flags titles that self-describe as clipart/icon/vector/silhouette', () => {
    expect(looksLikeIconOrVector('https://example.com/x.jpg', 'Abraham Lincoln drawing clipart, U.S')).toBe(true);
  });

  it('does not flag an ordinary museum-hosted portrait image', () => {
    expect(looksLikeIconOrVector('https://images.metmuseum.org/CRDImages/ad/original/SFcs325.jpg', 'Portrait of a Gentleman')).toBe(false);
  });
});
