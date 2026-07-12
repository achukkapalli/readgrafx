// pipeline/backfillCharacters.ts
import { createClient } from '@supabase/supabase-js';
import { extractCharactersForBook, insertCharacterAndSnapshot } from './extractCharacters';

export async function backfillCharactersForBook(bookId: string) {
  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);

  // No atomic swap: a failure anywhere after this delete (Groq rate limits, a
  // killed process, etc.) leaves the book with zero characters until a
  // successful rerun completes. This already happened live during this
  // script's own rollout -- see docs/implementationPlan.md's 2026-07-11
  // deviation note.
  const { error: deleteErr } = await supabase.from('characters').delete().eq('book_id', bookId);
  if (deleteErr) throw deleteErr;

  const { data: chunks, error: chunksErr } = await supabase
    .from('chunks')
    .select('id, order_index, abridged_text')
    .eq('book_id', bookId)
    .order('order_index');
  if (chunksErr) throw chunksErr;
  if (!chunks || chunks.length === 0) throw new Error(`No chunks found for book ${bookId}`);

  const chunkInputs = chunks.map(c => ({ id: c.id, orderIndex: c.order_index, text: c.abridged_text }));
  await extractCharactersForBook(bookId, chunkInputs, { insertCharacter: insertCharacterAndSnapshot });
}

if (require.main === module) {
  const bookId = process.argv[2];
  if (!bookId) throw new Error('Usage: npx tsx pipeline/backfillCharacters.ts <bookId>');
  backfillCharactersForBook(bookId)
    .then(() => console.log(`Backfill complete for book ${bookId}`))
    .catch(err => {
      console.error(err);
      process.exit(1);
    });
}
