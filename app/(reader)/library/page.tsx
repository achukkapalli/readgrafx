import { getSupabaseServerClient } from '@/lib/supabase/server';
import { BookCard } from '@/components/reader/BookCard';

export default async function LibraryPage() {
  const supabase = await getSupabaseServerClient();
  const { data: books } = await supabase.from('books').select('id, title, author, cover_image_url').eq('is_published', true).order('title');

  if (!books || books.length === 0) {
    return (
      <main className="mx-auto max-w-[1200px] px-5 py-24 md:px-16">
        <h1 className="mb-2 font-serif text-4xl font-bold">Library</h1>
        <p className="mt-8 text-center font-sans text-muted-foreground">
          No books here yet — check back soon for freshly illustrated classics.
        </p>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-[1200px] px-5 py-16 md:px-16 md:py-24">
      <header className="mb-16 text-center">
        <h1 className="font-serif text-[40px] font-bold tracking-tight text-foreground md:text-[64px]">Curated Classics</h1>
        <p className="mx-auto mt-4 max-w-[700px] font-serif text-lg text-muted-foreground">
          A digital treasury of world literature, meticulously bound for the focused reader.
        </p>
      </header>
      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
        {books.map(book => (
          <BookCard key={book.id} id={book.id} title={book.title} author={book.author} coverImageUrl={book.cover_image_url} />
        ))}
      </div>
    </main>
  );
}
