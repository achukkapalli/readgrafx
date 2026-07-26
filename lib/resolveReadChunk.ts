import type { getSupabaseServerClient } from '@/lib/supabase/server';

type SupabaseServerClient = Awaited<ReturnType<typeof getSupabaseServerClient>>;

export type ReadTarget = { chunkId: string; chapter: number; isResume: boolean };

export async function resolveReadChunkId(supabase: SupabaseServerClient, bookId: string): Promise<ReadTarget | null> {
  const { data: { user } } = await supabase.auth.getUser();
  if (user) {
    const { data: progress } = await supabase
      .from('reading_progress')
      .select('last_chunk_id')
      .eq('user_id', user.id)
      .eq('book_id', bookId)
      .maybeSingle();
    if (progress?.last_chunk_id) {
      const { data: chunk } = await supabase
        .from('chunks')
        .select('chapter')
        .eq('id', progress.last_chunk_id)
        .maybeSingle();
      if (chunk) {
        return { chunkId: progress.last_chunk_id, chapter: chunk.chapter, isResume: true };
      }
    }
  }

  const { data: firstChunk } = await supabase
    .from('chunks')
    .select('id, chapter')
    .eq('book_id', bookId)
    .order('order_index')
    .limit(1)
    .maybeSingle();

  return firstChunk ? { chunkId: firstChunk.id, chapter: firstChunk.chapter, isResume: false } : null;
}
