import { createClient } from '@supabase/supabase-js';
import { splitIntoChapters } from './lib/gutenberg';
import { abridgeChapter } from './abridge';
import { chunkChapter, insertChunks } from './chunk';
import { selectKeyMoments } from './selectKeyMoments';
import { extractCharactersForBook, insertCharacterAndSnapshot } from './extractCharacters';
import { extractScene } from './extractScene';
import { generateAndStoreIllustration } from './generateIllustrations';
import { generatePortraitForSnapshot } from './generatePortraits';

export async function runPipelineForBook(bookId: string) {
  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);

  const { data: book, error: bookErr } = await supabase
    .from('books')
    .select('source_url, art_style, abridgment_ratio')
    .eq('id', bookId)
    .single();
  if (bookErr) throw bookErr;

  const res = await fetch(book.source_url, { headers: { 'User-Agent': 'Mozilla/5.0 (ReadGrafX content pipeline)' } });
  if (!res.ok) throw new Error(`Failed to fetch ${book.source_url}: ${res.status} ${res.statusText}`);
  const rawHtml = await res.text();
  const rawChapters = splitIntoChapters(rawHtml);
  if (rawChapters.length === 0) throw new Error(`No chapter text extracted from ${book.source_url}`);

  let orderIndex = 0;
  const allChunks: { id: string; orderIndex: number; text: string; chapter: number }[] = [];

  for (let chapterNum = 0; chapterNum < rawChapters.length; chapterNum++) {
    const abridged = await abridgeChapter(rawChapters[chapterNum], book.abridgment_ratio);
    const paragraphs = chunkChapter(abridged);
    const inserted = await insertChunks(bookId, chapterNum + 1, orderIndex, paragraphs);
    inserted.forEach((row, i) => allChunks.push({ id: row.id, orderIndex: row.order_index, text: paragraphs[i], chapter: chapterNum + 1 }));
    orderIndex += paragraphs.length;
  }

  await extractCharactersForBook(bookId, allChunks, { insertCharacter: insertCharacterAndSnapshot });

  const { data: characters } = await supabase.from('characters').select('id, name').eq('book_id', bookId);
  const { data: snapshots } = await supabase.from('character_snapshots').select('*').in('character_id', (characters ?? []).map(c => c.id));

  const chaptersGrouped = new Map<number, typeof allChunks>();
  for (const chunk of allChunks) {
    if (!chaptersGrouped.has(chunk.chapter)) chaptersGrouped.set(chunk.chapter, []);
    chaptersGrouped.get(chunk.chapter)!.push(chunk);
  }

  for (const [, chapterChunks] of chaptersGrouped) {
    const moments = await selectKeyMoments(chapterChunks.map(c => ({ id: c.id, orderIndex: c.orderIndex, text: c.text })));
    for (const moment of moments) {
      const targetChunk = chapterChunks.find(c => c.id === moment.chunkId)!;
      const precedingContext = chapterChunks.filter(c => c.orderIndex < targetChunk.orderIndex).map(c => c.text).join('\n\n');
      const knownCharacterNames = (snapshots ?? [])
        .filter(s => allChunks.find(c => c.id === s.checkpoint_chunk_id)!.orderIndex <= targetChunk.orderIndex)
        .map(s => characters!.find(c => c.id === s.character_id)!.name);
      const knownCharacters = (characters ?? [])
        .filter(c => knownCharacterNames.includes(c.name))
        .map(c => ({ name: c.name, description: (snapshots ?? []).find(s => s.character_id === c.id)!.description }));

      const scene = await extractScene(targetChunk.text, precedingContext, knownCharacters);
      await generateAndStoreIllustration(bookId, targetChunk.id, scene, knownCharacters, book.art_style, moment.justification);
    }
  }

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
