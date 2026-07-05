import * as cheerio from 'cheerio';

const START_MARKER = /\*\*\* ?START OF (THE|THIS) PROJECT GUTENBERG EBOOK.*?\*\*\*/i;
const END_MARKER = /\*\*\* ?END OF (THE|THIS) PROJECT GUTENBERG EBOOK.*?\*\*\*/i;

export function stripGutenbergBoilerplate(rawHtml: string): string {
  const $ = cheerio.load(rawHtml);
  const text = $('body').text();
  const startMatch = text.match(START_MARKER);
  const endMatch = text.match(END_MARKER);
  const start = startMatch ? startMatch.index! + startMatch[0].length : 0;
  const end = endMatch ? endMatch.index! : text.length;
  return text.slice(start, end).trim();
}

/**
 * Gutenberg's "-images.html" template wraps each chapter in <div class="chapter">
 * (confirmed against Dr Jekyll and Mr Hyde, Metamorphosis). Short stories with no
 * chapter divisions (e.g. The Yellow Wallpaper) have none, so fall back to the
 * whole stripped text as a single chapter.
 */
export function splitIntoChapters(rawHtml: string): string[] {
  const $ = cheerio.load(rawHtml);
  const chapterDivs = $('div.chapter');

  if (chapterDivs.length === 0) {
    const stripped = stripGutenbergBoilerplate(rawHtml);
    return stripped.length > 0 ? [stripped] : [];
  }

  return chapterDivs
    .map((_, el) => $(el).text().trim())
    .get()
    .filter(text => text.length > 0);
}
