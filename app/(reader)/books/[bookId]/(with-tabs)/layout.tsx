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
      <nav className="mx-auto flex max-w-[1200px] items-center justify-between px-5 py-6 md:px-16">
        <Link
          href={`/books/${bookId}`}
          className="font-sans text-xs font-semibold tracking-widest text-muted-foreground uppercase hover:text-primary"
        >
          ← {book?.title ?? 'Overview'}
        </Link>
        <div className="flex items-center gap-8">
          {readTarget ? (
            <Link
              href={`/books/${bookId}/read/${readTarget.chapter}`}
              className="font-sans text-xs font-semibold tracking-widest text-foreground uppercase hover:text-secondary"
            >
              Read
            </Link>
          ) : (
            <span className="font-sans text-xs font-semibold tracking-widest text-muted-foreground uppercase">Read</span>
          )}
          <Link
            href={`/books/${bookId}/characters`}
            className="font-sans text-xs font-semibold tracking-widest text-foreground uppercase hover:text-secondary"
          >
            Characters
          </Link>
        </div>
      </nav>
      {children}
    </div>
  );
}
