import Link from 'next/link';
import { getSupabaseServerClient } from '@/lib/supabase/server';
import { resolveReadChunkId } from '@/lib/resolveReadChunk';

export default async function BookLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ bookId: string }>;
}) {
  const { bookId } = await params;
  const supabase = await getSupabaseServerClient();
  const readTarget = await resolveReadChunkId(supabase, bookId);
  const { data: book } = await supabase.from('books').select('title').eq('id', bookId).single();

  return (
    <div>
      <nav className="mx-auto flex max-w-2xl items-center justify-between px-6 py-3">
        <Link href={`/books/${bookId}`} className="font-sans text-sm text-muted-foreground hover:text-primary">
          ← {book?.title ?? 'Overview'}
        </Link>
        <div className="inline-flex gap-1 rounded-full bg-muted p-1">
          {readTarget ? (
            <Link
              href={`/books/${bookId}/read/${readTarget.chunkId}`}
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
