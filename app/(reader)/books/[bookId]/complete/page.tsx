import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getSupabaseServerClient } from '@/lib/supabase/server';
import { CompletionMarker } from '@/components/reader/CompletionMarker';

export default async function CompletePage({ params }: { params: Promise<{ bookId: string }> }) {
  const { bookId } = await params;
  const supabase = await getSupabaseServerClient();

  const { data: book } = await supabase.from('books').select('title, cover_image_url').eq('id', bookId).single();
  if (!book) {
    notFound();
  }

  const { count: totalChunks } = await supabase
    .from('chunks')
    .select('id', { count: 'exact', head: true })
    .eq('book_id', bookId);

  return (
    <main className="mx-auto max-w-xl px-5 py-24 text-center md:py-32">
      <CompletionMarker bookId={bookId} />
      {book.cover_image_url && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={book.cover_image_url}
          alt=""
          className="mx-auto h-48 w-32 object-cover shadow-[0_0_0_0.5px_var(--border)]"
        />
      )}
      <span className="mt-8 block font-sans text-xs font-semibold tracking-widest text-secondary uppercase">Finished</span>
      <h1 className="mt-4 font-serif text-3xl font-bold text-foreground md:text-4xl">You finished {book.title}!</h1>
      <p className="mt-3 font-sans text-muted-foreground">You read all {totalChunks ?? 0} passages.</p>
      <Link
        href="/library"
        className="mt-10 inline-block font-sans text-xs font-semibold tracking-widest text-muted-foreground uppercase hover:text-primary"
      >
        ← Library
      </Link>
    </main>
  );
}
