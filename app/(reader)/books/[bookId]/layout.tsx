import Link from 'next/link';
import { getSupabaseServerClient } from '@/lib/supabase/server';

export default async function BookLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ bookId: string }>;
}) {
  const { bookId } = await params;
  const supabase = await getSupabaseServerClient();

  let readChunkId: string | null = null;

  const { data: { user } } = await supabase.auth.getUser();
  if (user) {
    const { data: progress } = await supabase
      .from('reading_progress')
      .select('last_chunk_id')
      .eq('user_id', user.id)
      .eq('book_id', bookId)
      .maybeSingle();
    if (progress?.last_chunk_id) {
      readChunkId = progress.last_chunk_id;
    }
  }

  if (!readChunkId) {
    const { data: firstChunk } = await supabase
      .from('chunks')
      .select('id')
      .eq('book_id', bookId)
      .order('order_index')
      .limit(1)
      .maybeSingle();
    if (firstChunk) {
      readChunkId = firstChunk.id;
    }
  }

  return (
    <div>
      <nav className="mx-auto max-w-2xl px-6 py-3">
        <div className="inline-flex gap-1 rounded-full bg-muted p-1">
          {readChunkId ? (
            <Link
              href={`/books/${bookId}/read/${readChunkId}`}
              className="rounded-full px-4 py-1.5 font-sans text-sm hover:bg-card"
            >
              Read
            </Link>
          ) : (
            <span className="rounded-full px-4 py-1.5 font-sans text-sm text-muted-foreground">Read</span>
          )}
          <Link
            href={`/books/${bookId}/characters`}
            className="rounded-full px-4 py-1.5 font-sans text-sm hover:bg-card"
          >
            Characters
          </Link>
        </div>
      </nav>
      {children}
    </div>
  );
}
