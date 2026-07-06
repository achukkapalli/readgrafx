import { createClient } from '@supabase/supabase-js';
import { splitIntoChapters } from './lib/gutenberg';
import { abridgeChapter } from './abridge';
import { chunkChapter, insertChunks } from './chunk';
import { extractCharactersForBook, insertCharacterAndSnapshot } from './extractCharacters';
import { generatePortraitForSnapshot } from './generatePortraits';

type ChunkRecord = { id: string; orderIndex: number; text: string; chapter: number };
type BookRow = { source_url: string; art_style: string; abridgment_ratio: number };

/**
 * Runs the text-only phase (fetch/abridge/chunk, character extraction) and is
 * idempotent: if chunks or characters already exist for this book, it reuses
 * them instead of redoing (and re-paying for) the work. This lets the text
 * phase and the image-generation phase run as separate passes when needed
 * (e.g. the image provider is temporarily unavailable) without duplicating
 * chunks or re-running character extraction on resume.
 */
export async function prepareTextForBook(bookId: string): Promise<{ book: BookRow; allChunks: ChunkRecord[] }> {
  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);

  const { data: book, error: bookErr } = await supabase
    .from('books')
    .select('source_url, art_style, abridgment_ratio')
    .eq('id', bookId)
    .single();
  if (bookErr) throw bookErr;

  const { data: existingChunks, error: existingChunksErr } = await supabase
    .from('chunks')
    .select('id, chapter, order_index, abridged_text')
    .eq('book_id', bookId)
    .order('order_index');
  if (existingChunksErr) throw existingChunksErr;

  let allChunks: ChunkRecord[];
  if (existingChunks && existingChunks.length > 0) {
    allChunks = existingChunks.map(c => ({ id: c.id, orderIndex: c.order_index, text: c.abridged_text, chapter: c.chapter }));
  } else {
    const res = await fetch(book.source_url, { headers: { 'User-Agent': 'Mozilla/5.0 (ReadGrafX content pipeline)' } });
    if (!res.ok) throw new Error(`Failed to fetch ${book.source_url}: ${res.status} ${res.statusText}`);
    const rawHtml = await res.text();
    const rawChapters = splitIntoChapters(rawHtml);
    if (rawChapters.length === 0) throw new Error(`No chapter text extracted from ${book.source_url}`);

    let orderIndex = 0;
    allChunks = [];
    for (let chapterNum = 0; chapterNum < rawChapters.length; chapterNum++) {
      const abridged = await abridgeChapter(rawChapters[chapterNum], book.abridgment_ratio);
      const paragraphs = chunkChapter(abridged);
      const inserted = await insertChunks(bookId, chapterNum + 1, orderIndex, paragraphs);
      inserted.forEach((row, i) => allChunks.push({ id: row.id, orderIndex: row.order_index, text: paragraphs[i], chapter: chapterNum + 1 }));
      orderIndex += paragraphs.length;
    }
  }

  const { data: existingCharacters, error: charErr } = await supabase.from('characters').select('id').eq('book_id', bookId);
  if (charErr) throw charErr;

  if (!existingCharacters || existingCharacters.length === 0) {
    await extractCharactersForBook(bookId, allChunks, { insertCharacter: insertCharacterAndSnapshot });
  }

  return { book, allChunks };
}

/**
 * Scene illustrations (key-moment selection -> scene extraction -> image
 * generation) are deferred post-MVP -- see docs/implementationPlan.md Phase 8.
 * The code for that step still exists (selectKeyMoments.ts, extractScene.ts,
 * generateIllustrations.ts, the /api/illustrations route, IllustrationOverlay)
 * but is intentionally not called here. Character portraits stay in scope for
 * MVP and are still generated below.
 */
export async function runPipelineForBook(bookId: string) {
  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
  const { book } = await prepareTextForBook(bookId);

  const { data: characters } = await supabase.from('characters').select('id, name').eq('book_id', bookId);
  const { data: snapshots } = await supabase.from('character_snapshots').select('*').in('character_id', (characters ?? []).map(c => c.id));

  for (const snapshot of snapshots ?? []) {
    const character = characters!.find(c => c.id === snapshot.character_id)!;
    await generatePortraitForSnapshot(snapshot.id, character.name, snapshot.description, book.art_style);
  }

  await supabase.from('books').update({ is_published: true }).eq('id', bookId);
}

if (require.main === module) {
  const bookId = process.argv[2];
  if (!bookId) throw new Error('Usage: npx tsx pipeline/run.ts <bookId>');
  runPipelineForBook(bookId)
    .then(() => console.log(`Pipeline complete for book ${bookId}`))
    .catch(err => {
      console.error(err);
      process.exit(1);
    });
}
