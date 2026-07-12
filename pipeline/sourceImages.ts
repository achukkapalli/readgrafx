// pipeline/sourceImages.ts
import { createClient } from '@supabase/supabase-js';
import { searchOpenverse } from './lib/openverse';

export type BookImageInput = { id: string; title: string; author: string; coverImageUrl: string | null; authorImageUrl: string | null };
export type CharacterImageInput = { id: string; name: string; portraitUrl: string | null };

export type SourceImagesDeps = {
  searchImage: (query: string) => Promise<{ url: string; credit: string } | null>;
  updateBookImages: (bookId: string, patch: { coverImageUrl?: string; coverImageCredit?: string; authorImageUrl?: string; authorImageCredit?: string }) => Promise<void>;
  updateCharacterPortrait: (characterId: string, patch: { portraitUrl: string; portraitCredit: string }) => Promise<void>;
};

export async function sourceImagesForBook(book: BookImageInput, characters: CharacterImageInput[], deps: SourceImagesDeps): Promise<void> {
  if (!book.coverImageUrl) {
    const result = await deps.searchImage(`"${book.title}" ${book.author} book cover`);
    if (result) await deps.updateBookImages(book.id, { coverImageUrl: result.url, coverImageCredit: result.credit });
  }

  if (!book.authorImageUrl) {
    const result = await deps.searchImage(`${book.author} portrait`);
    if (result) await deps.updateBookImages(book.id, { authorImageUrl: result.url, authorImageCredit: result.credit });
  }

  for (const character of characters) {
    if (character.portraitUrl) continue;
    const result = await deps.searchImage(`"${book.title}" ${character.name} illustration`);
    if (result) await deps.updateCharacterPortrait(character.id, { portraitUrl: result.url, portraitCredit: result.credit });
  }
}

export async function runImageSourcingForBook(bookId: string): Promise<void> {
  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);

  const { data: book, error: bookErr } = await supabase
    .from('books')
    .select('id, title, author, cover_image_url, author_image_url')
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
      .select('portrait_url')
      .eq('character_id', c.id)
      .limit(1)
      .maybeSingle();
    characterInputs.push({ id: c.id, name: c.name, portraitUrl: snapshot?.portrait_url ?? null });
  }

  await sourceImagesForBook(
    { id: book.id, title: book.title, author: book.author, coverImageUrl: book.cover_image_url, authorImageUrl: book.author_image_url },
    characterInputs,
    {
      searchImage: searchOpenverse,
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
