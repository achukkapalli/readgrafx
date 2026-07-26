'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { getProgress } from '@/lib/readingProgress';

export function ContinueReadingButton({ bookId, firstChapter }: { bookId: string; firstChapter: number }) {
  const [target, setTarget] = useState<{ chapter: number; label: string }>({ chapter: firstChapter, label: 'Start Reading' });

  useEffect(() => {
    const progress = getProgress(bookId);
    if (!progress) return;
    if (progress.completedAt) {
      setTarget({ chapter: firstChapter, label: 'Read Again' });
    } else {
      setTarget({ chapter: progress.chapter, label: 'Continue Reading' });
    }
  }, [bookId, firstChapter]);

  return (
    <Button size="lg" nativeButton={false} render={<Link href={`/books/${bookId}/read/${target.chapter}`}>{target.label}</Link>} />
  );
}
