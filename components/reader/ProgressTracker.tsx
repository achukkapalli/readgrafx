'use client';

import { useEffect } from 'react';
import { setProgress } from '@/lib/readingProgress';

export function ProgressTracker({ bookId, chunkId, chapter, orderIndex, totalChunks }: { bookId: string; chunkId: string; chapter: number; orderIndex: number; totalChunks: number }) {
  useEffect(() => {
    setProgress(bookId, { lastChunkId: chunkId, chapter, orderIndex, totalChunks });
  }, [bookId, chunkId, chapter, orderIndex, totalChunks]);

  return null;
}
