import { getSupabaseServerClient } from '@/lib/supabase/server';
import { getBookCharacters } from '@/lib/getBookCharacters';
import { CharacterCard } from '@/components/reader/CharacterCard';

export default async function CharactersPage({ params }: { params: Promise<{ bookId: string }> }) {
  const { bookId } = await params;
  const supabase = await getSupabaseServerClient();
  const characters = await getBookCharacters(supabase, bookId);

  return (
    <main className="mx-auto max-w-2xl p-6">
      <h1 className="mb-6 font-serif text-2xl font-semibold">Characters</h1>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {characters.map(c => (
          <CharacterCard key={c.id} name={c.name} description={c.description} portraitUrl={c.portraitUrl} />
        ))}
      </div>
    </main>
  );
}
