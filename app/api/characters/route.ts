import { getSupabaseServerClient } from '@/lib/supabase/server';
import { NextResponse } from 'next/server';

export async function GET(req: Request) {
  const url = new URL(req.url);
  const bookId = url.searchParams.get('bookId');
  if (!bookId) return NextResponse.json({ error: 'bookId required' }, { status: 400 });

  const supabase = await getSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'unauthenticated' }, { status: 401 });

  // Server-side only — deliberately ignores any client-supplied position query param.
  const { data: progress } = await supabase
    .from('reading_progress')
    .select('last_chunk_id')
    .eq('user_id', user.id)
    .eq('book_id', bookId)
    .maybeSingle();
  if (!progress) return NextResponse.json({ characters: [] });

  const { data: currentChunk } = await supabase.from('chunks').select('order_index').eq('id', progress.last_chunk_id).single();

  const { data: characters } = await supabase
    .from('characters')
    .select('id, name, first_appearance_chunk_id, chunks!inner(order_index)')
    .eq('book_id', bookId)
    .lte('chunks.order_index', currentChunk!.order_index);

  const result = [];
  for (const character of characters ?? []) {
    const { data: snapshots } = await supabase
      .from('character_snapshots')
      .select('description, portrait_url, checkpoint_chunk_id, chunks!inner(order_index)')
      .eq('character_id', character.id)
      .lte('chunks.order_index', currentChunk!.order_index)
      .order('chunks(order_index)', { ascending: false })
      .limit(1);
    const latest = snapshots?.[0];
    result.push({ id: character.id, name: character.name, description: latest?.description, portraitUrl: latest?.portrait_url });
  }

  return NextResponse.json({ characters: result });
}
