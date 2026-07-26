'use client';

import { useEffect, useState } from 'react';
import { getProgress } from '@/lib/readingProgress';

export function BookProgressBar({ bookId }: { bookId: string }) {
  const [percent, setPercent] = useState<number | null>(null);
  const [finished, setFinished] = useState(false);

  useEffect(() => {
    const progress = getProgress(bookId);
    if (!progress) return;
    setFinished(!!progress.completedAt);
    setPercent(progress.totalChunks > 1 ? Math.round((progress.orderIndex / (progress.totalChunks - 1)) * 100) : 0);
  }, [bookId]);

  if (percent === null) return null;

  return (
    <div className="mt-2">
      <div className="h-1 w-full overflow-hidden rounded-full bg-muted">
        <div className="h-1 rounded-full bg-foreground" style={{ width: `${finished ? 100 : percent}%` }} />
      </div>
      <div className="mt-1 font-sans text-xs text-muted-foreground">{finished ? 'Finished' : `${percent}% read`}</div>
    </div>
  );
}
