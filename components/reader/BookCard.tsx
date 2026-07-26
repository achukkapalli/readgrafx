import Link from 'next/link';
import { Badge } from '@/components/ui/badge';
import { BookProgressBar } from '@/components/reader/BookProgressBar';

const POSTER_PALETTE = [
  { bg: '#E1522A', fg: '#FFF7F0' }, // vermillion
  { bg: '#C99A2E', fg: '#241F17' }, // ochre
  { bg: '#1F6F6B', fg: '#F2ECE0' }, // deep teal
  { bg: '#7A3B69', fg: '#F2ECE0' }, // plum
  { bg: '#274472', fg: '#F2ECE0' }, // navy
];

function posterColorForId(id: string): { bg: string; fg: string } {
  let hash = 0;
  for (let i = 0; i < id.length; i++) {
    hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  }
  return POSTER_PALETTE[hash % POSTER_PALETTE.length];
}

export function BookCard({ id, title, author, coverImageUrl }: { id: string; title: string; author: string; coverImageUrl: string | null }) {
  const { bg, fg } = posterColorForId(id);
  return (
    <Link href={`/books/${id}`} className="group flex flex-col">
      <div className="relative mb-4 aspect-[2/3] w-full overflow-hidden shadow-[0_0_0_0.5px_var(--border)] transition-transform duration-500 ease-out group-hover:-translate-y-2 group-hover:shadow-[0_20px_40px_-10px_rgba(0,0,0,0.25)]">
        {coverImageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={coverImageUrl}
            alt=""
            className="h-full w-full object-cover grayscale transition-all duration-700 group-hover:grayscale-0"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center p-6 text-center" style={{ backgroundColor: bg, color: fg }}>
            <span className="font-serif text-xl font-semibold leading-tight">{title}</span>
          </div>
        )}
        <Badge className="absolute top-3 right-3">Abridged Edition</Badge>
      </div>
      <div className="font-serif text-xl font-semibold leading-tight text-foreground">{title}</div>
      <div className="mt-1 font-sans text-xs font-semibold tracking-widest text-muted-foreground uppercase">{author}</div>
      <BookProgressBar bookId={id} />
    </Link>
  );
}
