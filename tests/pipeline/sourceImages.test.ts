// tests/pipeline/sourceImages.test.ts
import { describe, it, expect, vi } from 'vitest';
import { sourceImagesForBook } from '../../pipeline/sourceImages';

describe('sourceImagesForBook', () => {
  it('sources a cover and author image when both are null, and updates the book once for each', async () => {
    const searchImage = vi.fn(async (query: string) => ({ url: `https://example.com/${encodeURIComponent(query)}.jpg`, credit: 'Some Creator (cc0)' }));
    const updateBookImages = vi.fn(async () => {});
    const updateCharacterPortrait = vi.fn(async () => {});

    const book = { id: 'book-1', title: 'The Yellow Wallpaper', author: 'Charlotte Perkins Gilman', coverImageUrl: null, authorImageUrl: null };

    await sourceImagesForBook(book, [], { searchImage, updateBookImages, updateCharacterPortrait });

    expect(searchImage).toHaveBeenCalledWith('"The Yellow Wallpaper" Charlotte Perkins Gilman book cover');
    expect(searchImage).toHaveBeenCalledWith('Charlotte Perkins Gilman portrait');
    expect(updateBookImages).toHaveBeenCalledWith('book-1', expect.objectContaining({ coverImageUrl: expect.any(String), coverImageCredit: 'Some Creator (cc0)' }));
    expect(updateBookImages).toHaveBeenCalledWith('book-1', expect.objectContaining({ authorImageUrl: expect.any(String), authorImageCredit: 'Some Creator (cc0)' }));
  });

  it('never overwrites a cover or author image that is already set', async () => {
    const searchImage = vi.fn(async () => ({ url: 'https://example.com/new.jpg', credit: 'x' }));
    const updateBookImages = vi.fn(async () => {});
    const updateCharacterPortrait = vi.fn(async () => {});

    const book = { id: 'book-1', title: 'T', author: 'A', coverImageUrl: 'https://existing.com/cover.jpg', authorImageUrl: 'https://existing.com/author.jpg' };

    await sourceImagesForBook(book, [], { searchImage, updateBookImages, updateCharacterPortrait });

    expect(searchImage).not.toHaveBeenCalled();
    expect(updateBookImages).not.toHaveBeenCalled();
  });

  it('sources a portrait only for characters whose portraitUrl is null, skipping the rest', async () => {
    const searchImage = vi.fn(async () => ({ url: 'https://example.com/portrait.jpg', credit: 'Some Creator (cc0)' }));
    const updateBookImages = vi.fn(async () => {});
    const updateCharacterPortrait = vi.fn(async () => {});

    const book = { id: 'book-1', title: 'Jekyll and Hyde', author: 'R. L. Stevenson', coverImageUrl: 'set', authorImageUrl: 'set' };
    const characters = [
      { id: 'char-1', name: 'Mr. Utterson', description: 'A rugged and serious lawyer with a reserved demeanor.', portraitUrl: null },
      { id: 'char-2', name: 'Dr. Jekyll', description: 'A complex man of significant means.', portraitUrl: 'https://existing.com/jekyll.jpg' },
    ];

    await sourceImagesForBook(book, characters, { searchImage, updateBookImages, updateCharacterPortrait });

    expect(searchImage).toHaveBeenCalledTimes(1);
    expect(searchImage).toHaveBeenCalledWith('lawyer portrait', { category: 'illustration,digitized_artwork' });
    expect(updateCharacterPortrait).toHaveBeenCalledWith('char-1', { portraitUrl: 'https://example.com/portrait.jpg', portraitCredit: 'Some Creator (cc0)' });
    expect(updateCharacterPortrait).not.toHaveBeenCalledWith('char-2', expect.anything());
  });

  it('does not call updateBookImages/updateCharacterPortrait when the search returns null', async () => {
    const searchImage = vi.fn(async () => null);
    const updateBookImages = vi.fn(async () => {});
    const updateCharacterPortrait = vi.fn(async () => {});

    const book = { id: 'book-1', title: 'T', author: 'A', coverImageUrl: null, authorImageUrl: null };
    const characters = [{ id: 'char-1', name: 'Someone', description: 'A mysterious figure.', portraitUrl: null }];

    await sourceImagesForBook(book, characters, { searchImage, updateBookImages, updateCharacterPortrait });

    expect(updateBookImages).not.toHaveBeenCalled();
    expect(updateCharacterPortrait).not.toHaveBeenCalled();
  });
});
