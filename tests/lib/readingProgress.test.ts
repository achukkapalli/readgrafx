import { describe, it, expect, beforeEach } from 'vitest';
import { getProgress, setProgress, markCompleted } from '../../lib/readingProgress';

function makeFakeLocalStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => { store.set(key, value); },
    removeItem: (key: string) => { store.delete(key); },
  };
}

beforeEach(() => {
  (globalThis as any).localStorage = makeFakeLocalStorage();
});

describe('readingProgress', () => {
  it('returns null when there is no stored progress', () => {
    expect(getProgress('book-1')).toBeNull();
  });

  it('stores and retrieves progress with completedAt initially null', () => {
    setProgress('book-1', { lastChunkId: 'c5', chapter: 2, orderIndex: 4, totalChunks: 10 });
    expect(getProgress('book-1')).toEqual({ lastChunkId: 'c5', chapter: 2, orderIndex: 4, totalChunks: 10, completedAt: null });
  });

  it('keeps books separate by id', () => {
    setProgress('book-1', { lastChunkId: 'c5', chapter: 2, orderIndex: 4, totalChunks: 10 });
    setProgress('book-2', { lastChunkId: 'x1', chapter: 1, orderIndex: 0, totalChunks: 3 });
    expect(getProgress('book-1')?.lastChunkId).toBe('c5');
    expect(getProgress('book-2')?.lastChunkId).toBe('x1');
  });

  it('updating progress again after completion preserves the existing completedAt', () => {
    setProgress('book-1', { lastChunkId: 'c5', chapter: 2, orderIndex: 4, totalChunks: 10 });
    markCompleted('book-1');
    setProgress('book-1', { lastChunkId: 'c6', chapter: 2, orderIndex: 5, totalChunks: 10 });
    const progress = getProgress('book-1');
    expect(progress?.completedAt).not.toBeNull();
    expect(progress?.lastChunkId).toBe('c6');
  });

  it('markCompleted does nothing if there is no existing progress for the book', () => {
    markCompleted('never-started-book');
    expect(getProgress('never-started-book')).toBeNull();
  });
});
