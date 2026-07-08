'use client';
import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { CharacterCard } from '@/components/reader/CharacterCard';
import { Skeleton } from '@/components/ui/skeleton';

type Character = { id: string; name: string; description: string; portraitUrl: string | null };

export default function CharactersPage() {
  const { bookId } = useParams<{ bookId: string }>();
  const [characters, setCharacters] = useState<Character[] | null>(null);

  useEffect(() => {
    setCharacters(null);
    fetch(`/api/characters?bookId=${bookId}`).then(r => r.json()).then(data => setCharacters(data.characters ?? []));
  }, [bookId]);

  return (
    <main className="mx-auto max-w-2xl p-6">
      <h1 className="mb-6 font-serif text-2xl font-semibold">Characters (met so far)</h1>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {characters === null
          ? Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-24 rounded-xl" />)
          : characters.map(c => <CharacterCard key={c.id} name={c.name} description={c.description} portraitUrl={c.portraitUrl} />)}
      </div>
    </main>
  );
}
