import Link from 'next/link';
import { Badge } from '@/components/ui/badge';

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
    <Link
      href={`/books/${id}`}
      className="relative block overflow-hidden rounded-xl p-6 transition-transform hover:-translate-y-1"
      style={coverImageUrl ? undefined : { backgroundColor: bg, color: fg }}
    >
      {coverImageUrl && (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={coverImageUrl} alt="" className="absolute inset-0 h-full w-full object-cover" />
          <div className="absolute inset-0 bg-black/45" />
        </>
      )}
      <div className="relative" style={coverImageUrl ? { color: '#FFF7F0' } : undefined}>
        <Badge variant="secondary" className="mb-4">
          Abridged Edition
        </Badge>
        <div className="font-serif text-2xl font-semibold leading-tight">{title}</div>
        <div className="mt-2 font-sans text-sm opacity-80">{author}</div>
      </div>
    </Link>
  );
}
