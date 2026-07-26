import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getSupabaseServerClient } from '@/lib/supabase/server';
import { resolveReadChunkId } from '@/lib/resolveReadChunk';
import { getBookCharacters } from '@/lib/getBookCharacters';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ContinueReadingButton } from '@/components/reader/ContinueReadingButton';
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
  const characters = (await getBookCharacters(supabase, bookId)).slice(0, 3);

  return (
    <main className="mx-auto max-w-[1200px] px-5 py-16 md:px-16 md:py-24">
      <Link
        href="/library"
        className="mb-10 inline-block font-sans text-xs font-semibold tracking-widest text-muted-foreground uppercase hover:text-primary"
      >
        ← Library
      </Link>
      <div className="flex flex-col items-center gap-12 lg:flex-row lg:items-start lg:gap-24">
        <div className="flex w-full justify-center lg:w-1/2 lg:justify-start">
          <div className="relative aspect-[2/3] w-full max-w-[420px] overflow-hidden shadow-[0_0_0_0.5px_var(--border)]">
            {book.cover_image_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={book.cover_image_url} alt="" className="h-full w-full object-cover" />
            ) : (
              <div className="flex h-full w-full items-center justify-center bg-muted p-6 text-center font-serif text-2xl font-semibold text-muted-foreground">
                {book.title}
              </div>
            )}
          </div>
        </div>
        <div className="w-full pt-4 lg:w-1/2">
          <Badge className="mb-6">Abridged Edition</Badge>
          <h1 className="font-serif text-[40px] leading-tight font-bold text-foreground md:text-[56px]">{book.title}</h1>
          <div className="mt-6 mb-10 flex items-center gap-3">
            {book.author_image_url && (
              <Avatar className="size-10">
                <AvatarImage src={book.author_image_url} alt={book.author} className="grayscale" />
                <AvatarFallback>{book.author.slice(0, 2).toUpperCase()}</AvatarFallback>
              </Avatar>
            )}
            <span className="font-serif text-xl text-foreground">{book.author}</span>
          </div>
          {book.description && (
            <p className="reading-body max-w-[540px] text-lg leading-relaxed whitespace-pre-line text-muted-foreground">
              {book.description}
            </p>
          )}
          <div className="mt-10 flex flex-wrap gap-4">
            {readTarget && <ContinueReadingButton bookId={bookId} firstChapter={readTarget.chapter} />}
            <Button
              variant="outline"
              size="lg"
              nativeButton={false}
              render={<Link href={`/books/${bookId}/characters`}>Meet the Characters</Link>}
            />
          </div>
        </div>
      </div>

      {characters.length > 0 && (
        <section className="mt-32 border-t border-border pt-16">
          <h2 className="mb-12 text-center font-serif text-3xl font-semibold text-foreground md:text-4xl">Key Figures</h2>
          <div className="grid grid-cols-1 gap-8 sm:grid-cols-3">
            {characters.map(character => (
              <Link key={character.id} href={`/books/${bookId}/characters`} className="group block">
                <div className="mb-4 aspect-square w-full overflow-hidden bg-muted">
                  {character.portraitUrl && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={character.portraitUrl}
                      alt={character.name}
                      className="h-full w-full object-cover transition-transform duration-700 [filter:grayscale(100%)_contrast(120%)_brightness(90%)_sepia(20%)] group-hover:scale-105"
                    />
                  )}
                </div>
                <h3 className="font-serif text-lg font-semibold text-foreground">{character.name}</h3>
                {character.description && (
                  <p className="mt-1 line-clamp-2 font-sans text-sm text-muted-foreground">{character.description}</p>
                )}
              </Link>
            ))}
          </div>
        </section>
      )}
    </main>
  );
}
