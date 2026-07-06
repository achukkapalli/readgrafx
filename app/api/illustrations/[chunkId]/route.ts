import { getSupabaseServerClient } from '@/lib/supabase/server';
import { NextResponse } from 'next/server';

export async function GET(_req: Request, { params }: { params: Promise<{ chunkId: string }> }) {
  const { chunkId } = await params;
  const supabase = await getSupabaseServerClient();
  const { data } = await supabase.from('illustrations').select('image_url').eq('chunk_id', chunkId).maybeSingle();
  if (!data) return NextResponse.json({ error: 'not found' }, { status: 404 });
  return NextResponse.json({ imageUrl: data.image_url });
}
