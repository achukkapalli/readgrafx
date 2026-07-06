'use client';
import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';

type Character = { id: string; name: string; description: string; portraitUrl: string | null };

export default function CharactersPage() {
  const { bookId } = useParams<{ bookId: string }>();
  const [characters, setCharacters] = useState<Character[]>([]);

  useEffect(() => {
    fetch(`/api/characters?bookId=${bookId}`).then(r => r.json()).then(data => setCharacters(data.characters ?? []));
  }, [bookId]);

  return (
    <main className="mx-auto max-w-xl p-6">
      <h1 className="text-xl font-semibold mb-4">Characters (met so far)</h1>
      <ul className="space-y-4">
        {characters.map(c => (
          <li key={c.id} className="flex gap-3">
            {c.portraitUrl && <img src={c.portraitUrl} alt={c.name} className="h-16 w-16 rounded-full object-cover" />}
            <div>
              <div className="font-medium">{c.name}</div>
              <div className="text-sm text-gray-600">{c.description}</div>
            </div>
          </li>
        ))}
      </ul>
    </main>
  );
}
