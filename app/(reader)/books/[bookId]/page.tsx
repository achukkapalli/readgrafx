import { notFound, redirect } from 'next/navigation';
import { getSupabaseServerClient } from '@/lib/supabase/server';
import { resolveReadChunkId } from '@/lib/resolveReadChunk';

export default async function BookIndexPage({ params }: { params: Promise<{ bookId: string }> }) {
  const { bookId } = await params;
  const supabase = await getSupabaseServerClient();
  const chunkId = await resolveReadChunkId(supabase, bookId);

  if (!chunkId) {
    notFound();
  }

  redirect(`/books/${bookId}/read/${chunkId}`);
}
