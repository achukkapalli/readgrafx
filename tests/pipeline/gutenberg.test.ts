import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { stripGutenbergBoilerplate, splitIntoChapters } from '../../pipeline/lib/gutenberg';

describe('gutenberg ingestion', () => {
  it('strips license header and footer', () => {
    const raw = readFileSync('tests/pipeline/fixtures/jekyll-hyde-sample.html', 'utf-8');
    const stripped = stripGutenbergBoilerplate(raw);
    expect(stripped).not.toContain('PROJECT GUTENBERG');
    expect(stripped).not.toContain('*** START OF');
    expect(stripped).not.toContain('*** END OF');
  });

  it('splits into per-chapter text using the source\'s div.chapter markup', () => {
    const raw = readFileSync('tests/pipeline/fixtures/jekyll-hyde-sample.html', 'utf-8');
    const chapters = splitIntoChapters(raw);
    expect(chapters.length).toBe(2);
    expect(chapters[0]).toContain('STORY OF THE DOOR');
    expect(chapters[1]).toContain('SEARCH FOR MR. HYDE');
  });

  it('falls back to a single chapter when the source has no chapter divisions', () => {
    const noChapterHtml = `<html><body><span>*** START OF THE PROJECT GUTENBERG EBOOK TEST ***</span><p>Just one short story, no chapter breaks.</p><span>*** END OF THE PROJECT GUTENBERG EBOOK TEST ***</span></body></html>`;
    const chapters = splitIntoChapters(noChapterHtml);
    expect(chapters.length).toBe(1);
    expect(chapters[0]).toContain('Just one short story');
  });
});
