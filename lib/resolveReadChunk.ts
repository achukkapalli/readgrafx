import type { getSupabaseServerClient } from '@/lib/supabase/server';

type SupabaseServerClient = Awaited<ReturnType<typeof getSupabaseServerClient>>;

export type ReadTarget = { chunkId: string; isResume: boolean };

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
      return { chunkId: progress.last_chunk_id, isResume: true };
    }
  }

  const { data: firstChunk } = await supabase
    .from('chunks')
    .select('id')
    .eq('book_id', bookId)
    .order('order_index')
    .limit(1)
    .maybeSingle();

  return firstChunk ? { chunkId: firstChunk.id, isResume: false } : null;
}
