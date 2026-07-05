import { createClient } from '@supabase/supabase-js';

export function chunkChapter(abridgedText: string): string[] {
  return abridgedText
    .split(/\n{2,}/)
    .map(p => p.trim())
    .filter(p => p.length > 0);
}

export async function insertChunks(bookId: string, chapter: number, startingOrderIndex: number, texts: string[]) {
  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
  const rows = texts.map((abridged_text, i) => ({
    book_id: bookId,
    chapter,
    order_index: startingOrderIndex + i,
    abridged_text,
  }));
  const { data, error } = await supabase.from('chunks').insert(rows).select('id, order_index');
  if (error) throw error;
  return data as { id: string; order_index: number }[];
}
