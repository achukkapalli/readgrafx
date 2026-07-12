// pipeline/lib/openverse.ts
export type ImageResult = { url: string; credit: string };

const OPENVERSE_SEARCH_URL = 'https://api.openverse.org/v1/images/';

export async function searchOpenverse(query: string, options?: { category?: string }): Promise<ImageResult | null> {
  const params = new URLSearchParams({ q: query, license: 'cc0,pdm', page_size: '1' });
  if (options?.category) params.set('category', options.category);

  try {
    const res = await fetch(`${OPENVERSE_SEARCH_URL}?${params.toString()}`);
    if (!res.ok) return null;

    const data = await res.json();
    const first = data.results?.[0];
    if (!first?.url) return null;

    return {
      url: first.url,
      credit: first.creator ? `${first.creator} (${first.license})` : String(first.license ?? 'public domain'),
    };
  } catch {
    return null;
  }
}
