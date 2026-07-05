# ReadGrafX — Sample Batch: Public Domain Source URLs

*For use by the content ingestion pipeline (see ReadGrafX_Technical_Spec.md §2). All sources are Project Gutenberg. All titles are public-domain-in-the-US; if hosting outside the US, verify local copyright term before use (see note at bottom).*

## Fast pipeline-testing picks (short, low-risk — test the abridging + illustration pipeline before committing to longer books)

| Title | Author | URL |
|---|---|---|
| The Yellow Wallpaper | Charlotte Perkins Gilman | https://www.gutenberg.org/cache/epub/1952/pg1952-images.html |
| The Metamorphosis | Franz Kafka | https://www.gutenberg.org/cache/epub/5200/pg5200-images.html |
| The Strange Case of Dr Jekyll and Mr Hyde | Robert Louis Stevenson | https://www.gutenberg.org/cache/epub/43/pg43-images.html |

## Core sample batch — genre-diverse

| Title | Author | URL |
|---|---|---|
| Dracula | Bram Stoker | https://www.gutenberg.org/cache/epub/345/pg345-images.html |
| Frankenstein | Mary Shelley | https://www.gutenberg.org/cache/epub/84/pg84-images.html |
| Wuthering Heights | Emily Brontë | https://www.gutenberg.org/cache/epub/768/pg768-images.html |
| Jane Eyre | Charlotte Brontë | https://www.gutenberg.org/cache/epub/1260/pg1260-images.html |
| Pride and Prejudice | Jane Austen | https://www.gutenberg.org/cache/epub/1342/pg1342-images.html |
| The Picture of Dorian Gray | Oscar Wilde | https://www.gutenberg.org/cache/epub/174/pg174-images.html |
| Carmilla | Joseph Sheridan Le Fanu | https://www.gutenberg.org/cache/epub/10007/pg10007-images.html |
| The Great Gatsby | F. Scott Fitzgerald | https://www.gutenberg.org/cache/epub/64317/pg64317-images.html |
| Anne of Green Gables | L. M. Montgomery | https://www.gutenberg.org/cache/epub/45/pg45-images.html |

## Notes for the ingestion script

- URL pattern for any additional Gutenberg title: `https://www.gutenberg.org/cache/epub/{id}/pg{id}-images.html` (HTML with embedded illustrations/structure) — a plain-text variant is usually also available at `https://www.gutenberg.org/files/{id}/{id}-0.txt` if the pipeline prefers plain text over HTML.
- Each page begins with Project Gutenberg's standard license header and ends with a matching footer — the ingestion script should strip everything before `*** START OF THE PROJECT GUTENBERG EBOOK ***` and after `*** END OF THE PROJECT GUTENBERG EBOOK ***` before passing text into the abridging step.
- **The Great Gatsby** entered US public domain in 2021 (published 1925, 95-year term) — more recent than the rest of this batch. If ReadGrafX is hosted or serving readers outside the US, double-check local public domain status for this title specifically before including it; the Victorian-era titles above predate this concern by decades in virtually every jurisdiction.
- For heavier automated access beyond this small fixed batch, Project Gutenberg asks that bulk/scripted downloading go through their mirror servers rather than the main site — not a concern for a one-time pull of ~12 titles, but worth knowing if the library is expanded significantly later.
