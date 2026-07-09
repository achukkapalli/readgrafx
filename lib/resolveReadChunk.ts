import type { getSupabaseServerClient } from '@/lib/supabase/server';

type SupabaseServerClient = Awaited<ReturnType<typeof getSupabaseServerClient>>;

export async function resolveReadChunkId(supabase: SupabaseServerClient, bookId: string): Promise<string | null> {
  const { data: { user } } = await supabase.auth.getUser();
  if (user) {
    const { data: progress } = await supabase
      .from('reading_progress')
      .select('last_chunk_id')
      .eq('user_id', user.id)
      .eq('book_id', bookId)
      .maybeSingle();
    if (progress?.last_chunk_id) {
      return progress.last_chunk_id;
    }
  }

  const { data: firstChunk } = await supabase
    .from('chunks')
    .select('id')
    .eq('book_id', bookId)
    .order('order_index')
    .limit(1)
    .maybeSingle();

  return firstChunk?.id ?? null;
}
