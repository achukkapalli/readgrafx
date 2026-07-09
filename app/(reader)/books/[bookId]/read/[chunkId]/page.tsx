import { getSupabaseServerClient } from '@/lib/supabase/server';
import Link from 'next/link';
import { Button } from '@/components/ui/button';

export default async function ReadPage({ params }: { params: Promise<{ bookId: string; chunkId: string }> }) {
  const { bookId, chunkId } = await params;
  const supabase = await getSupabaseServerClient();

  const { data: chunk } = await supabase.from('chunks').select('*').eq('id', chunkId).single();
  const { data: nextChunk } = await supabase
    .from('chunks')
    .select('id')
    .eq('book_id', bookId)
    .gt('order_index', chunk!.order_index)
    .order('order_index')
    .limit(1)
    .maybeSingle();
  const { count: totalChunks } = await supabase
    .from('chunks')
    .select('id', { count: 'exact', head: true })
    .eq('book_id', bookId);

  const progressPct = totalChunks && totalChunks > 1 ? Math.round((chunk!.order_index / (totalChunks - 1)) * 100) : 0;

  return (
    <main className="mx-auto max-w-xl p-6">
      <div className="mb-6 h-1.5 w-full rounded-full bg-muted">
        <div className="h-1.5 rounded-full bg-primary transition-all" style={{ width: `${progressPct}%` }} />
      </div>
      <p className="mb-4 font-sans text-xs uppercase tracking-wide text-muted-foreground">Abridged Edition</p>
      <p className="font-serif text-lg leading-relaxed">{chunk!.abridged_text}</p>
      {nextChunk && (
        <Button
          className="mt-6"
          nativeButton={false}
          render={<Link href={`/books/${bookId}/read/${nextChunk.id}`}>Next</Link>}
        />
      )}
    </main>
  );
}
