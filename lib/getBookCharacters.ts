import type { getSupabaseServerClient } from '@/lib/supabase/server';

type SupabaseServerClient = Awaited<ReturnType<typeof getSupabaseServerClient>>;

export type BookCharacter = { id: string; name: string; description: string; portraitUrl: string | null };

export async function getBookCharacters(supabase: SupabaseServerClient, bookId: string): Promise<BookCharacter[]> {
  const { data: characters } = await supabase
    .from('characters')
    .select('id, name')
    .eq('book_id', bookId);

  const result: BookCharacter[] = [];
  for (const character of characters ?? []) {
    const { data: snapshots } = await supabase
      .from('character_snapshots')
      .select('description, portrait_url, chunks!inner(order_index)')
      .eq('character_id', character.id)
      .order('chunks(order_index)', { ascending: true })
      .limit(1);
    const first = snapshots?.[0];
    result.push({
      id: character.id,
      name: character.name,
      description: first?.description ?? '',
      portraitUrl: first?.portrait_url ?? null,
    });
  }
  return result;
}
