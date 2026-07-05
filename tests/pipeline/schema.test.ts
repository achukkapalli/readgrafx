import { describe, it, expect } from 'vitest';
import { createClient } from '@supabase/supabase-js';

describe('core schema', () => {
  it('inserts a book and cascades a chunk', async () => {
    const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
    const { data: book, error: bookErr } = await supabase
      .from('books')
      .insert({ title: 'Test Book', author: 'Test Author', source_url: 'https://example.com', art_style: 'watercolor', abridgment_ratio: 0.5 })
      .select()
      .single();
    expect(bookErr).toBeNull();

    const { data: chunk, error: chunkErr } = await supabase
      .from('chunks')
      .insert({ book_id: book!.id, chapter: 1, order_index: 0, abridged_text: 'Once upon a time.' })
      .select()
      .single();
    expect(chunkErr).toBeNull();
    expect(chunk!.book_id).toBe(book!.id);

    await supabase.from('books').delete().eq('id', book!.id); // cascades chunk
  });
});
