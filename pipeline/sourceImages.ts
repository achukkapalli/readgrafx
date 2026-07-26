// pipeline/sourceImages.ts
import { createClient } from '@supabase/supabase-js';
import { searchOpenverse } from './lib/openverse';

export type BookImageInput = { id: string; title: string; author: string; sourceUrl: string; coverImageUrl: string | null; authorImageUrl: string | null };
export type CharacterImageInput = { id: string; name: string; description: string; portraitUrl: string | null };

export type SourceImagesDeps = {
  searchImage: (
    query: string,
    options?: { category?: string; excludeUrls?: Set<string>; strictCharacterFilter?: boolean }
  ) => Promise<{ url: string; credit: string } | null>;
  // Character portraits use a dedicated search path (Openverse, restricted to
  // digitized_artwork + the shared title-based filters -- see
  // pipeline/lib/imageContentFilters.ts). No vision-model verification: Groq
  // (the only provider already wired into this pipeline without a billing
  // wall) currently has no vision-capable model available, and adding a paid
  // provider for this was explicitly ruled out.
  searchCharacterImage: (
    query: string,
    options?: { excludeUrls?: Set<string>; strictCharacterFilter?: boolean }
  ) => Promise<{ url: string; credit: string } | null>;
  fetchGutenbergCover: (sourceUrl: string) => Promise<{ url: string; credit: string } | null>;
  updateBookImages: (bookId: string, patch: { coverImageUrl?: string; coverImageCredit?: string; authorImageUrl?: string; authorImageCredit?: string }) => Promise<void>;
  updateCharacterPortrait: (characterId: string, patch: { portraitUrl: string; portraitCredit: string }) => Promise<void>;
};

// Openverse is a general PD/CC media library, not a book-cover database: a
// title+author+"book cover" query returns 0 results for real classic titles
// (confirmed live), and looser queries return irrelevant matches (e.g. an
// unrelated painting for "Metamorphosis"). Gutenberg hosts a reliable,
// correctly-matched cover thumbnail for every ebook it serves, so we prefer
// that and only fall back to Openverse if a title wasn't sourced from Gutenberg
// or somehow has no cover asset there.
export async function resolveGutenbergCoverUrl(sourceUrl: string): Promise<{ url: string; credit: string } | null> {
  const match = sourceUrl.match(/\/epub\/(\d+)\//);
  if (!match) return null;

  const gutenbergId = match[1];
  const url = `https://www.gutenberg.org/cache/epub/${gutenbergId}/pg${gutenbergId}.cover.medium.jpg`;
  try {
    const res = await fetch(url, { method: 'HEAD' });
    if (!res.ok) return null;
    return { url, credit: 'Project Gutenberg' };
  } catch {
    return null;
  }
}

const CHARACTER_ROLE_WORDS = [
  'lawyer', 'butler', 'clerk', 'gentleman', 'lady', 'doctor', 'physician', 'servant', 'maid',
  'nurse', 'sister', 'mother', 'father', 'brother', 'daughter', 'son', 'wife', 'husband',
  'narrator', 'king', 'queen', 'prince', 'princess', 'soldier', 'sailor', 'captain', 'priest',
  'teacher', 'professor', 'student', 'merchant', 'banker', 'judge', 'detective', 'inspector',
  'artist', 'writer', 'poet', 'knight', 'lord', 'count', 'countess', 'duke', 'duchess',
  'governess', 'housekeeper', 'cook', 'footman', 'coachman',
];

function inferRoleFromTitle(name: string): string {
  if (/^Dr\.?\s/.test(name)) return 'doctor';
  if (/^(Mrs|Miss|Ms)\.?\s/.test(name)) return 'lady';
  if (/^Mr\.?\s/.test(name)) return 'gentleman';
  return 'person';
}

export function buildCharacterPortraitQuery(name: string, description: string): string {
  const lowerDescription = description.toLowerCase();
  // Word-boundary match, not plain substring: a substring check would let
  // "son" false-match inside "Utterson" or "personality" (both appear
  // constantly in this project's generated descriptions).
  const foundRole = CHARACTER_ROLE_WORDS.find(role => new RegExp(`\\b${role}\\b`).test(lowerDescription));
  const role = foundRole ?? inferRoleFromTitle(name);
  return `${role} portrait`;
}

export async function sourceImagesForBook(book: BookImageInput, characters: CharacterImageInput[], deps: SourceImagesDeps): Promise<void> {
  if (!book.coverImageUrl) {
    const result = (await deps.fetchGutenbergCover(book.sourceUrl)) ?? (await deps.searchImage(`"${book.title}" ${book.author} book cover`));
    if (result) await deps.updateBookImages(book.id, { coverImageUrl: result.url, coverImageCredit: result.credit });
  }

  if (!book.authorImageUrl) {
    const result = await deps.searchImage(`${book.author} portrait`);
    if (result) await deps.updateBookImages(book.id, { authorImageUrl: result.url, authorImageCredit: result.credit });
  }

  // Seeded with every portrait already assigned in this book (not just ones we
  // assign below) so a freshly-sourced portrait can never collide with an
  // existing one, and updated as we go so two characters in the same run never
  // land on the same image either.
  const usedPortraitUrls = new Set(characters.map(c => c.portraitUrl).filter((url): url is string => Boolean(url)));

  for (const character of characters) {
    if (character.portraitUrl) continue;
    const query = buildCharacterPortraitQuery(character.name, character.description);
    const result = await deps.searchCharacterImage(query, {
      excludeUrls: new Set(usedPortraitUrls),
      strictCharacterFilter: true,
    });
    if (result) {
      usedPortraitUrls.add(result.url);
      await deps.updateCharacterPortrait(character.id, { portraitUrl: result.url, portraitCredit: result.credit });
    }
  }
}

export async function runImageSourcingForBook(bookId: string): Promise<void> {
  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);

  const { data: book, error: bookErr } = await supabase
    .from('books')
    .select('id, title, author, source_url, cover_image_url, author_image_url')
    .eq('id', bookId)
    .single();
  if (bookErr) throw bookErr;

  const { data: characterRows, error: charErr } = await supabase.from('characters').select('id, name').eq('book_id', bookId);
  if (charErr) throw charErr;

  // Each character currently has exactly one character_snapshots row (Phase 4's
  // extraction only ever inserts one, at first appearance) -- same assumption
  // lib/getBookCharacters.ts relies on for reads. .limit(1) here is a null-check
  // for "does this character have a portrait yet," not a spoiler-safety query.
  const characterInputs: CharacterImageInput[] = [];
  for (const c of characterRows ?? []) {
    const { data: snapshot } = await supabase
      .from('character_snapshots')
      .select('portrait_url, description')
      .eq('character_id', c.id)
      .limit(1)
      .maybeSingle();
    characterInputs.push({ id: c.id, name: c.name, description: snapshot?.description ?? '', portraitUrl: snapshot?.portrait_url ?? null });
  }

  await sourceImagesForBook(
    { id: book.id, title: book.title, author: book.author, sourceUrl: book.source_url, coverImageUrl: book.cover_image_url, authorImageUrl: book.author_image_url },
    characterInputs,
    {
      searchImage: searchOpenverse,
      searchCharacterImage: (query, options) => searchOpenverse(query, { ...options, category: 'digitized_artwork' }),
      fetchGutenbergCover: resolveGutenbergCoverUrl,
      updateBookImages: async (id, patch) => {
        const row: Record<string, string> = {};
        if (patch.coverImageUrl) row.cover_image_url = patch.coverImageUrl;
        if (patch.coverImageCredit) row.cover_image_credit = patch.coverImageCredit;
        if (patch.authorImageUrl) row.author_image_url = patch.authorImageUrl;
        if (patch.authorImageCredit) row.author_image_credit = patch.authorImageCredit;
        const { error } = await supabase.from('books').update(row).eq('id', id);
        if (error) throw error;
      },
      updateCharacterPortrait: async (characterId, patch) => {
        const { error } = await supabase
          .from('character_snapshots')
          .update({ portrait_url: patch.portraitUrl, portrait_credit: patch.portraitCredit })
          .eq('character_id', characterId);
        if (error) throw error;
      },
    }
  );
}

if (require.main === module) {
  const bookId = process.argv[2];
  if (!bookId) throw new Error('Usage: npx tsx pipeline/sourceImages.ts <bookId>');
  runImageSourcingForBook(bookId)
    .then(() => console.log(`Image sourcing complete for book ${bookId}`))
    .catch(err => {
      console.error(err);
      process.exit(1);
    });
}
