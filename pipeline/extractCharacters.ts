import Groq from 'groq-sdk';
import { createClient } from '@supabase/supabase-js';
import { buildCharacterExtractionPrompt } from './prompts/extractCharacters';
import { parseJsonResponse } from './lib/parseJsonResponse';
import { createChatCompletionWithRetry } from './lib/groqRetry';

const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });

type ChunkInput = { id: string; orderIndex: number; text: string };
type InsertCharacterFn = (row: { bookId: string; name: string; description: string; firstAppearanceChunkId: string }) => Promise<{ id: string }>;

export async function extractCharactersForBook(
  bookId: string,
  chunksInOrder: ChunkInput[],
  deps: { insertCharacter: InsertCharacterFn }
) {
  const sorted = [...chunksInOrder].sort((a, b) => a.orderIndex - b.orderIndex);
  let textSoFar = '';

  for (const chunk of sorted) {
    const prompt = buildCharacterExtractionPrompt(textSoFar, chunk.text);
    const completion = await createChatCompletionWithRetry(groq, {
      model: 'meta-llama/llama-4-scout-17b-16e-instruct',
      max_tokens: 1024,
      messages: [{ role: 'user', content: prompt }],
    });
    const content = completion.choices[0]?.message?.content;
    if (!content) throw new Error('Unexpected empty response from character extraction call');

    const newCharacters = parseJsonResponse<{ name: string; description: string }[]>(content);
    for (const c of newCharacters) {
      await deps.insertCharacter({ bookId, name: c.name, description: c.description, firstAppearanceChunkId: chunk.id });
    }
    textSoFar += (textSoFar ? '\n\n' : '') + chunk.text;
  }
}

export async function insertCharacterAndSnapshot(row: { bookId: string; name: string; description: string; firstAppearanceChunkId: string }) {
  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
  const { data: character, error: charErr } = await supabase
    .from('characters')
    .insert({ book_id: row.bookId, name: row.name, first_appearance_chunk_id: row.firstAppearanceChunkId })
    .select()
    .single();
  if (charErr) throw charErr;

  const { error: snapErr } = await supabase
    .from('character_snapshots')
    .insert({ character_id: character.id, checkpoint_chunk_id: row.firstAppearanceChunkId, description: row.description });
  if (snapErr) throw snapErr;

  return { id: character.id as string };
}
