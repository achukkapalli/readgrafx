import { getSupabaseServerClient } from '@/lib/supabase/server';
import { NextResponse } from 'next/server';

export async function POST(req: Request) {
  const supabase = await getSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'unauthenticated' }, { status: 401 });

  const { bookId, chunkId } = await req.json();

  // Never trust that chunkId actually belongs to bookId -- reading_progress.last_chunk_id
  // has no DB constraint tying it to book_id, and /api/characters trusts this row's
  // chunk position to gate spoilers. Writing a mismatched pair here would let a user
  // point their own progress at a chunk from a different (e.g. longer) book and leak
  // that other book's full character list.
  const { data: chunk } = await supabase.from('chunks').select('book_id').eq('id', chunkId).maybeSingle();
  if (!chunk || chunk.book_id !== bookId) {
    return NextResponse.json({ error: 'chunkId does not belong to bookId' }, { status: 400 });
  }

  const { error } = await supabase
    .from('reading_progress')
    .upsert({ user_id: user.id, book_id: bookId, last_chunk_id: chunkId, updated_at: new Date().toISOString() });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ ok: true });
}
