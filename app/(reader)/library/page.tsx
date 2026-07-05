import { getSupabaseServerClient } from '@/lib/supabase/server';
import Link from 'next/link';

export default async function LibraryPage() {
  const supabase = await getSupabaseServerClient();
  const { data: books } = await supabase.from('books').select('id, title, author').eq('is_published', true).order('title');

  return (
    <main className="mx-auto max-w-2xl p-6">
      <h1 className="text-2xl font-semibold mb-4">Library</h1>
      <ul className="space-y-3">
        {(books ?? []).map(book => (
          <li key={book.id}>
            <Link href={`/books/${book.id}`} className="block rounded border p-4 hover:bg-gray-50">
              <div className="font-medium">{book.title}</div>
              <div className="text-sm text-gray-500">{book.author} · Abridged Edition</div>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
