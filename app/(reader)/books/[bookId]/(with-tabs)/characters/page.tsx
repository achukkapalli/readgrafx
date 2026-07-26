import { getSupabaseServerClient } from '@/lib/supabase/server';
import { getBookCharacters } from '@/lib/getBookCharacters';
import { CharacterCard } from '@/components/reader/CharacterCard';

export default async function CharactersPage({ params }: { params: Promise<{ bookId: string }> }) {
  const { bookId } = await params;
  const supabase = await getSupabaseServerClient();
  const { data: book } = await supabase.from('books').select('title').eq('id', bookId).single();
  const characters = await getBookCharacters(supabase, bookId);

  return (
    <main className="mx-auto max-w-[1200px] px-5 py-16 md:px-16 md:py-24">
      <header className="mb-16 text-center">
        <span className="font-sans text-xs font-semibold tracking-widest text-secondary uppercase">Dramatis Personae</span>
        <h1 className="mt-4 font-serif text-4xl font-bold text-foreground md:text-5xl">{book?.title ?? 'Characters'}</h1>
        <div className="mx-auto mt-10 h-px w-24 bg-border" />
      </header>
      <div className="grid grid-cols-1 gap-x-10 gap-y-16 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {characters.map(c => (
          <CharacterCard key={c.id} name={c.name} description={c.description} portraitUrl={c.portraitUrl} />
        ))}
      </div>
    </main>
  );
}
