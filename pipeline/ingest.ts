import { createClient } from '@supabase/supabase-js';
import { splitIntoChapters } from './lib/gutenberg';

const FAST_TEST_BOOKS = [
  { title: 'The Yellow Wallpaper', author: 'Charlotte Perkins Gilman', url: 'https://www.gutenberg.org/cache/epub/1952/pg1952-images.html' },
  { title: 'The Metamorphosis', author: 'Franz Kafka', url: 'https://www.gutenberg.org/cache/epub/5200/pg5200-images.html' },
  { title: 'The Strange Case of Dr Jekyll and Mr Hyde', author: 'Robert Louis Stevenson', url: 'https://www.gutenberg.org/cache/epub/43/pg43-images.html' },
];

export async function ingestBook(sourceUrl: string, title: string, author: string) {
  const res = await fetch(sourceUrl, { headers: { 'User-Agent': 'Mozilla/5.0 (ReadGrafX content pipeline)' } });
  if (!res.ok) throw new Error(`Failed to fetch ${sourceUrl}: ${res.status} ${res.statusText}`);
  const rawHtml = await res.text();
  const chapters = splitIntoChapters(rawHtml);
  if (chapters.length === 0) throw new Error(`No chapter text extracted from ${sourceUrl}`);

  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
  const { data: book, error } = await supabase
    .from('books')
    .insert({ title, author, source_url: sourceUrl, art_style: 'painterly watercolor', abridgment_ratio: 0.5, is_published: false })
    .select()
    .single();
  if (error) throw error;

  return { bookId: book.id as string, chapters };
}

async function main() {
  for (const entry of FAST_TEST_BOOKS) {
    const { bookId, chapters } = await ingestBook(entry.url, entry.title, entry.author);
    console.log(`Ingested "${entry.title}" -> book_id=${bookId}, ${chapters.length} chapters`);
  }
}

if (require.main === module) main();
