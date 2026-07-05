import { getSupabaseServerClient } from '@/lib/supabase/server';
import Link from 'next/link';

export default async function ReadPage({ params }: { params: Promise<{ bookId: string; chunkId: string }> }) {
  const { bookId, chunkId } = await params;
  const supabase = await getSupabaseServerClient();

  const { data: chunk } = await supabase.from('chunks').select('*').eq('id', chunkId).single();
  const { data: illustration } = await supabase.from('illustrations').select('id').eq('chunk_id', chunkId).maybeSingle();
  const { data: nextChunk } = await supabase
    .from('chunks')
    .select('id')
    .eq('book_id', bookId)
    .gt('order_index', chunk!.order_index)
    .order('order_index')
    .limit(1)
    .maybeSingle();

  return (
    <main className="mx-auto max-w-xl p-6">
      <p className="text-xs uppercase tracking-wide text-gray-400 mb-4">Abridged Edition</p>
      <p className="leading-relaxed">{chunk!.abridged_text}</p>
      {illustration && (
        <button className="mt-4 text-sm text-blue-600 underline" data-testid="illustrate-indicator">
          Illustrate this scene
        </button>
      )}
      {nextChunk && (
        <Link
          href={`/books/${bookId}/read/${nextChunk.id}`}
          className="mt-6 inline-block rounded bg-gray-900 px-4 py-2 text-white"
        >
          Next
        </Link>
      )}
    </main>
  );
}
