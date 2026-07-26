// tests/pipeline/sourceImages.test.ts
import { describe, it, expect, vi } from 'vitest';
import { sourceImagesForBook } from '../../pipeline/sourceImages';

describe('sourceImagesForBook', () => {
  it('sources a cover from Gutenberg when available, and an author image, without touching Openverse for the cover', async () => {
    const searchImage = vi.fn(async (query: string) => ({ url: `https://example.com/${encodeURIComponent(query)}.jpg`, credit: 'Some Creator (cc0)' }));
    const searchCharacterImage = vi.fn(async () => null);
    const fetchGutenbergCover = vi.fn(async () => ({ url: 'https://www.gutenberg.org/cache/epub/1952/pg1952.cover.medium.jpg', credit: 'Project Gutenberg' }));
    const updateBookImages = vi.fn(async () => {});
    const updateCharacterPortrait = vi.fn(async () => {});

    const book = { id: 'book-1', title: 'The Yellow Wallpaper', author: 'Charlotte Perkins Gilman', sourceUrl: 'https://www.gutenberg.org/cache/epub/1952/pg1952-images.html', coverImageUrl: null, authorImageUrl: null };

    await sourceImagesForBook(book, [], { searchImage, searchCharacterImage, fetchGutenbergCover, updateBookImages, updateCharacterPortrait });

    expect(fetchGutenbergCover).toHaveBeenCalledWith(book.sourceUrl);
    expect(searchImage).not.toHaveBeenCalledWith('"The Yellow Wallpaper" Charlotte Perkins Gilman book cover');
    expect(searchImage).toHaveBeenCalledWith('Charlotte Perkins Gilman portrait');
    expect(updateBookImages).toHaveBeenCalledWith('book-1', { coverImageUrl: 'https://www.gutenberg.org/cache/epub/1952/pg1952.cover.medium.jpg', coverImageCredit: 'Project Gutenberg' });
    expect(updateBookImages).toHaveBeenCalledWith('book-1', expect.objectContaining({ authorImageUrl: expect.any(String), authorImageCredit: 'Some Creator (cc0)' }));
  });

  it('falls back to an Openverse cover search when Gutenberg has no cover for this book', async () => {
    const searchImage = vi.fn(async (query: string) => ({ url: `https://example.com/${encodeURIComponent(query)}.jpg`, credit: 'Some Creator (cc0)' }));
    const searchCharacterImage = vi.fn(async () => null);
    const fetchGutenbergCover = vi.fn(async () => null);
    const updateBookImages = vi.fn(async () => {});
    const updateCharacterPortrait = vi.fn(async () => {});

    const book = { id: 'book-1', title: 'The Yellow Wallpaper', author: 'Charlotte Perkins Gilman', sourceUrl: 'https://example.com/not-gutenberg', coverImageUrl: null, authorImageUrl: null };

    await sourceImagesForBook(book, [], { searchImage, searchCharacterImage, fetchGutenbergCover, updateBookImages, updateCharacterPortrait });

    expect(searchImage).toHaveBeenCalledWith('"The Yellow Wallpaper" Charlotte Perkins Gilman book cover');
    expect(updateBookImages).toHaveBeenCalledWith('book-1', expect.objectContaining({ coverImageUrl: expect.any(String), coverImageCredit: 'Some Creator (cc0)' }));
  });

  it('never overwrites a cover or author image that is already set', async () => {
    const searchImage = vi.fn(async () => ({ url: 'https://example.com/new.jpg', credit: 'x' }));
    const searchCharacterImage = vi.fn(async () => null);
    const fetchGutenbergCover = vi.fn(async () => ({ url: 'https://example.com/gutenberg.jpg', credit: 'Project Gutenberg' }));
    const updateBookImages = vi.fn(async () => {});
    const updateCharacterPortrait = vi.fn(async () => {});

    const book = { id: 'book-1', title: 'T', author: 'A', sourceUrl: 'https://www.gutenberg.org/cache/epub/1/pg1-images.html', coverImageUrl: 'https://existing.com/cover.jpg', authorImageUrl: 'https://existing.com/author.jpg' };

    await sourceImagesForBook(book, [], { searchImage, searchCharacterImage, fetchGutenbergCover, updateBookImages, updateCharacterPortrait });

    expect(fetchGutenbergCover).not.toHaveBeenCalled();
    expect(searchImage).not.toHaveBeenCalled();
    expect(updateBookImages).not.toHaveBeenCalled();
  });

  it('sources a portrait via searchCharacterImage only for characters whose portraitUrl is null, skipping the rest', async () => {
    const searchImage = vi.fn(async () => ({ url: 'https://example.com/unused.jpg', credit: 'x' }));
    const searchCharacterImage = vi.fn(async () => ({ url: 'https://example.com/portrait.jpg', credit: 'Some Creator (cc0)' }));
    const fetchGutenbergCover = vi.fn(async () => null);
    const updateBookImages = vi.fn(async () => {});
    const updateCharacterPortrait = vi.fn(async () => {});

    const book = { id: 'book-1', title: 'Jekyll and Hyde', author: 'R. L. Stevenson', sourceUrl: 'https://www.gutenberg.org/cache/epub/43/pg43-images.html', coverImageUrl: 'set', authorImageUrl: 'set' };
    const characters = [
      { id: 'char-1', name: 'Mr. Utterson', description: 'A rugged and serious lawyer with a reserved demeanor.', portraitUrl: null },
      { id: 'char-2', name: 'Dr. Jekyll', description: 'A complex man of significant means.', portraitUrl: 'https://existing.com/jekyll.jpg' },
    ];

    await sourceImagesForBook(book, characters, { searchImage, searchCharacterImage, fetchGutenbergCover, updateBookImages, updateCharacterPortrait });

    expect(searchCharacterImage).toHaveBeenCalledTimes(1);
    expect(searchCharacterImage).toHaveBeenCalledWith('lawyer portrait', {
      excludeUrls: new Set(['https://existing.com/jekyll.jpg']),
      strictCharacterFilter: true,
    });
    expect(updateCharacterPortrait).toHaveBeenCalledWith('char-1', { portraitUrl: 'https://example.com/portrait.jpg', portraitCredit: 'Some Creator (cc0)' });
    expect(updateCharacterPortrait).not.toHaveBeenCalledWith('char-2', expect.anything());
  });

  it('does not call updateBookImages/updateCharacterPortrait when the search returns null', async () => {
    const searchImage = vi.fn(async () => null);
    const searchCharacterImage = vi.fn(async () => null);
    const fetchGutenbergCover = vi.fn(async () => null);
    const updateBookImages = vi.fn(async () => {});
    const updateCharacterPortrait = vi.fn(async () => {});

    const book = { id: 'book-1', title: 'T', author: 'A', sourceUrl: 'https://example.com/not-gutenberg', coverImageUrl: null, authorImageUrl: null };
    const characters = [{ id: 'char-1', name: 'Someone', description: 'A mysterious figure.', portraitUrl: null }];

    await sourceImagesForBook(book, characters, { searchImage, searchCharacterImage, fetchGutenbergCover, updateBookImages, updateCharacterPortrait });

    expect(updateBookImages).not.toHaveBeenCalled();
    expect(updateCharacterPortrait).not.toHaveBeenCalled();
  });

  it('excludes portraits already used by an earlier character in the same run, so two characters never get the same image', async () => {
    const searchImage = vi.fn(async () => ({ url: 'https://example.com/unused.jpg', credit: 'x' }));
    const searchCharacterImage = vi.fn(async () => ({ url: 'https://example.com/only-result.jpg', credit: 'x' }));
    const fetchGutenbergCover = vi.fn(async () => null);
    const updateBookImages = vi.fn(async () => {});
    const updateCharacterPortrait = vi.fn(async () => {});

    const book = { id: 'book-1', title: 'Metamorphosis', author: 'Franz Kafka', sourceUrl: 'https://example.com/not-gutenberg', coverImageUrl: 'set', authorImageUrl: 'set' };
    const characters = [
      { id: 'char-1', name: 'Gregor Samsa', description: 'A mysterious figure.', portraitUrl: null },
      { id: 'char-2', name: 'Grete Samsa', description: 'A mysterious figure.', portraitUrl: null },
    ];

    await sourceImagesForBook(book, characters, { searchImage, searchCharacterImage, fetchGutenbergCover, updateBookImages, updateCharacterPortrait });

    const secondCallOptions = (searchCharacterImage.mock.calls[1] as any[])[1];
    expect(secondCallOptions.excludeUrls.has('https://example.com/only-result.jpg')).toBe(true);
  });
});
