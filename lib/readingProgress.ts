export type ReadingProgress = {
  lastChunkId: string;
  chapter: number;
  orderIndex: number;
  totalChunks: number;
  completedAt: string | null;
};

function storageKey(bookId: string): string {
  return `readgrafx:progress:${bookId}`;
}

export function getProgress(bookId: string): ReadingProgress | null {
  const raw = localStorage.getItem(storageKey(bookId));
  if (!raw) return null;
  try {
    return JSON.parse(raw) as ReadingProgress;
  } catch {
    return null;
  }
}

export function setProgress(bookId: string, progress: { lastChunkId: string; chapter: number; orderIndex: number; totalChunks: number }): void {
  const existing = getProgress(bookId);
  const next: ReadingProgress = { ...progress, completedAt: existing?.completedAt ?? null };
  localStorage.setItem(storageKey(bookId), JSON.stringify(next));
}

export function markCompleted(bookId: string): void {
  const existing = getProgress(bookId);
  if (!existing) return;
  const next: ReadingProgress = { ...existing, completedAt: new Date().toISOString() };
  localStorage.setItem(storageKey(bookId), JSON.stringify(next));
}
