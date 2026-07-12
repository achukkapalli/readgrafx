import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getSupabaseServerClient } from '@/lib/supabase/server';
import { resolveReadChunkId } from '@/lib/resolveReadChunk';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';

export default async function BookOverviewPage({ params }: { params: Promise<{ bookId: string }> }) {
  const { bookId } = await params;
  const supabase = await getSupabaseServerClient();

  const { data: book } = await supabase
    .from('books')
    .select('title, author, description, cover_image_url, author_image_url')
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
      <div className="flex gap-6">
        {book.cover_image_url && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={book.cover_image_url} alt="" className="h-48 w-32 shrink-0 rounded-lg object-cover shadow-md" />
        )}
        <div>
          <Badge variant="secondary" className="mb-4 block w-fit">
            Abridged Edition
          </Badge>
          <h1 className="font-serif text-3xl font-semibold">{book.title}</h1>
          <div className="mt-1 flex items-center gap-2">
            {book.author_image_url && (
              <Avatar className="size-6">
                <AvatarImage src={book.author_image_url} alt={book.author} />
                <AvatarFallback>{book.author.slice(0, 2).toUpperCase()}</AvatarFallback>
              </Avatar>
            )}
            <p className="font-sans text-sm text-muted-foreground">{book.author}</p>
          </div>
        </div>
      </div>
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
