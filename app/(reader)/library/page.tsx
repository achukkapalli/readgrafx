import { getSupabaseServerClient } from '@/lib/supabase/server';
import { BookCard } from '@/components/reader/BookCard';

export default async function LibraryPage() {
  const supabase = await getSupabaseServerClient();
  const { data: books } = await supabase.from('books').select('id, title, author, cover_image_url').eq('is_published', true).order('title');

  if (!books || books.length === 0) {
    return (
      <main className="mx-auto max-w-4xl p-6">
        <h1 className="mb-2 font-serif text-3xl font-semibold">Library</h1>
        <p className="mt-8 text-center font-sans text-muted-foreground">
          No books here yet — check back soon for freshly illustrated classics.
        </p>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-4xl p-6">
      <h1 className="mb-6 font-serif text-3xl font-semibold">Library</h1>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3">
        {books.map(book => (
          <BookCard key={book.id} id={book.id} title={book.title} author={book.author} coverImageUrl={book.cover_image_url} />
        ))}
      </div>
    </main>
  );
}
