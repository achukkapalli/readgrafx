'use client';

import { useEffect, useState } from 'react';

// Cosmetic-only: reflects scroll position within the current chapter page.
// Not persisted anywhere -- reading_progress stays chunk-granular for now.
export function ScrollProgressBar() {
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    const onScroll = () => {
      const { scrollTop, scrollHeight, clientHeight } = document.documentElement;
      const max = scrollHeight - clientHeight;
      setProgress(max > 0 ? (scrollTop / max) * 100 : 0);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <div
      className="fixed top-0 left-0 z-50 h-0.5 bg-secondary transition-[width] duration-100 ease-out"
      style={{ width: `${progress}%` }}
    />
  );
}
