import Groq from 'groq-sdk';
import { createClient } from '@supabase/supabase-js';
import { buildCastListPrompt } from './prompts/extractCast';
import { buildCharacterExtractionPrompt } from './prompts/extractCharacters';
import { createJsonChatCompletion } from './lib/groqRetry';

const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });

type ChunkInput = { id: string; orderIndex: number; text: string };
type InsertCharacterFn = (row: { bookId: string; name: string; description: string; firstAppearanceChunkId: string }) => Promise<{ id: string }>;

export async function extractCharactersForBook(
  bookId: string,
  chunksInOrder: ChunkInput[],
  deps: { insertCharacter: InsertCharacterFn }
) {
  const sorted = [...chunksInOrder].sort((a, b) => a.orderIndex - b.orderIndex);
  const fullBookText = sorted.map(c => c.text).join('\n\n');

  const roster = await createJsonChatCompletion<string[]>(groq, {
    model: 'meta-llama/llama-4-scout-17b-16e-instruct',
    max_tokens: 512,
    messages: [{ role: 'user', content: buildCastListPrompt(fullBookText) }],
  });

  const captured = new Set<string>();
  const CONTEXT_WINDOW_CHUNKS = 20;
  const recentChunks: string[] = [];

  for (const chunk of sorted) {
    const textSoFar = recentChunks.join('\n\n');
    const prompt = buildCharacterExtractionPrompt(textSoFar, chunk.text, roster);
    const newCharacters = await createJsonChatCompletion<{ name: string; description: string }[]>(groq, {
      model: 'meta-llama/llama-4-scout-17b-16e-instruct',
      max_tokens: 1024,
      messages: [{ role: 'user', content: prompt }],
    });
    for (const c of newCharacters) {
      if (captured.has(c.name)) continue;
      if (!c.description || !c.description.trim()) continue;
      captured.add(c.name);
      await deps.insertCharacter({ bookId, name: c.name, description: c.description, firstAppearanceChunkId: chunk.id });
    }
    recentChunks.push(chunk.text);
    if (recentChunks.length > CONTEXT_WINDOW_CHUNKS) recentChunks.shift();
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
