// pipeline/lib/openverse.ts
import { isUnsuitableCharacterCandidate } from './imageContentFilters';

export type ImageResult = { url: string; credit: string };

const OPENVERSE_SEARCH_URL = 'https://api.openverse.org/v1/images/';

export {
  looksLikeNamedRealPerson,
  looksLikeUnclearFace,
  looksLikeMultiplePeople,
  looksLikeIconOrVector,
} from './imageContentFilters';

export async function searchOpenverse(
  query: string,
  options?: { category?: string; excludeUrls?: Set<string>; strictCharacterFilter?: boolean }
): Promise<ImageResult | null> {
  const needsCandidatePool = Boolean(options?.excludeUrls?.size || options?.strictCharacterFilter);
  const params = new URLSearchParams({ q: query, license: 'cc0,pdm', page_size: needsCandidatePool ? '20' : '1' });
  if (options?.category) params.set('category', options.category);

  try {
    const res = await fetch(`${OPENVERSE_SEARCH_URL}?${params.toString()}`);
    if (!res.ok) return null;

    const data = await res.json();
    const candidates: Array<{ url?: string; title?: string; creator?: string; license?: string }> = data.results ?? [];

    for (const candidate of candidates) {
      if (!candidate.url) continue;
      if (options?.excludeUrls?.has(candidate.url)) continue;
      if (options?.strictCharacterFilter && isUnsuitableCharacterCandidate(candidate.url, candidate.title)) continue;

      return {
        url: candidate.url,
        credit: candidate.creator ? `${candidate.creator} (${candidate.license})` : String(candidate.license ?? 'public domain'),
      };
    }

    return null;
  } catch {
    return null;
  }
}
