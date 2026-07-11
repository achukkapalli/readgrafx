import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getSupabaseServerClient } from '@/lib/supabase/server';
import { resolveReadChunkId } from '@/lib/resolveReadChunk';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';

export default async function BookOverviewPage({ params }: { params: Promise<{ bookId: string }> }) {
  const { bookId } = await params;
  const supabase = await getSupabaseServerClient();

  const { data: book } = await supabase
    .from('books')
    .select('title, author, description')
    .eq('id', bookId)
    .single();

  if (!book) {
    notFound();
  }

  const readTarget = await resolveReadChunkId(supabase, bookId);

  return (
    <main className="mx-auto max-w-2xl p-6">
      <Link href="/library" className="mb-6 inline-block font-sans text-sm text-muted-foreground hover:text-primary">
        ← Library
      </Link>
      <Badge variant="secondary" className="mb-4 block w-fit">
        Abridged Edition
      </Badge>
      <h1 className="font-serif text-3xl font-semibold">{book.title}</h1>
      <p className="mt-1 font-sans text-sm text-muted-foreground">{book.author}</p>
      {book.description && (
        <p className="mt-6 font-serif text-base leading-relaxed whitespace-pre-line">{book.description}</p>
      )}
      <div className="mt-8 flex gap-3">
        {readTarget && (
          <Button
            nativeButton={false}
            render={
              <Link href={`/books/${bookId}/read/${readTarget.chunkId}`}>
                {readTarget.isResume ? 'Continue Reading' : 'Start Reading'}
              </Link>
            }
          />
        )}
        <Button
          variant="outline"
          nativeButton={false}
          render={<Link href={`/books/${bookId}/characters`}>Meet the Characters</Link>}
        />
      </div>
    </main>
  );
}
