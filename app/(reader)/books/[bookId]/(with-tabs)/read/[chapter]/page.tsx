import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { getSupabaseServerClient } from '@/lib/supabase/server';
import { ScrollProgressBar } from '@/components/reader/ScrollProgressBar';
import { ProgressTracker } from '@/components/reader/ProgressTracker';

export default async function ReadPage({ params }: { params: Promise<{ bookId: string; chapter: string }> }) {
  const { bookId, chapter } = await params;
  const chapterNum = Number(chapter);
  const supabase = await getSupabaseServerClient();

  const { data: book } = await supabase.from('books').select('title').eq('id', bookId).single();

  const { data: chunks } = await supabase
    .from('chunks')
    .select('id, abridged_text, order_index')
    .eq('book_id', bookId)
    .eq('chapter', chapterNum)
    .order('order_index');

  if (!chunks || chunks.length === 0) {
    notFound();
  }

  const { data: previousChapter } = await supabase
    .from('chunks')
    .select('id')
    .eq('book_id', bookId)
    .eq('chapter', chapterNum - 1)
    .limit(1)
    .maybeSingle();

  const { data: nextChapter } = await supabase
    .from('chunks')
    .select('id')
    .eq('book_id', bookId)
    .eq('chapter', chapterNum + 1)
    .limit(1)
    .maybeSingle();

  const { count: totalChunks } = await supabase
    .from('chunks')
    .select('id', { count: 'exact', head: true })
    .eq('book_id', bookId);

  const lastChunk = chunks[chunks.length - 1];

  return (
    <main className="relative">
      <ScrollProgressBar />
      <ProgressTracker bookId={bookId} chunkId={lastChunk.id} chapter={chapterNum} orderIndex={lastChunk.order_index} totalChunks={totalChunks ?? 0} />
      <article className="mx-auto max-w-[700px] px-5 py-16 md:py-24">
        <header className="mb-16 text-center">
          <span className="font-sans text-xs font-semibold tracking-widest text-secondary uppercase">
            Chapter {chapterNum}
          </span>
          {book?.title && <h1 className="mt-4 font-serif text-3xl font-bold text-foreground">{book.title}</h1>}
        </header>
        <div className="reading-body space-y-8 text-lg leading-[1.8] text-foreground">
          {chunks.map((chunk, i) => (
            <p
              key={chunk.id}
              className={
                i === 0
                  ? 'first-letter:float-left first-letter:pt-1 first-letter:pr-2 first-letter:font-serif first-letter:text-7xl first-letter:font-bold'
                  : undefined
              }
            >
              {chunk.abridged_text}
            </p>
          ))}
        </div>
        <div className="mt-24 flex items-center justify-between border-t border-border pt-12">
          {previousChapter ? (
            <Link
              href={`/books/${bookId}/read/${chapterNum - 1}`}
              className="group flex items-center gap-4 text-foreground hover:text-secondary"
            >
              <span className="flex size-14 items-center justify-center rounded-full border border-border transition-colors group-hover:bg-foreground group-hover:text-background">
                <ArrowLeft className="size-5" />
              </span>
              <span className="font-sans text-xs font-semibold tracking-widest uppercase">Previous</span>
            </Link>
          ) : (
            <span />
          )}
          {nextChapter ? (
            <Link
              href={`/books/${bookId}/read/${chapterNum + 1}`}
              className="group flex items-center gap-4 text-foreground hover:text-secondary"
            >
              <span className="font-sans text-xs font-semibold tracking-widest uppercase">Next</span>
              <span className="flex size-14 items-center justify-center rounded-full border border-border transition-colors group-hover:bg-foreground group-hover:text-background">
                <ArrowRight className="size-5" />
              </span>
            </Link>
          ) : (
            <Link
              href={`/books/${bookId}/complete`}
              className="group flex items-center gap-4 text-foreground hover:text-secondary"
            >
              <span className="font-sans text-xs font-semibold tracking-widest uppercase">Finish {book?.title ?? 'the Book'}</span>
              <span className="flex size-14 items-center justify-center rounded-full border border-border transition-colors group-hover:bg-foreground group-hover:text-background">
                <ArrowRight className="size-5" />
              </span>
            </Link>
          )}
        </div>
      </article>
    </main>
  );
}
