'use client';

import { useEffect } from 'react';
import { markCompleted } from '@/lib/readingProgress';

export function CompletionMarker({ bookId }: { bookId: string }) {
  useEffect(() => {
    markCompleted(bookId);
  }, [bookId]);

  return null;
}
