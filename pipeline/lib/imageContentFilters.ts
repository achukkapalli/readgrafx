// pipeline/lib/imageContentFilters.ts
// Title-based heuristics shared by every image search provider used to source
// character portraits (Openverse, Google Custom Search, ...). None of these
// require looking at the image itself -- they only inspect the search
// result's title/URL metadata, so they're a cheap first line of defense, not
// a substitute for an actual vision check.

// Museum/PD illustration archives are full of portraits of specific,
// sometimes famous, real people ("Abraham Lincoln drawing clipart", "Antony
// Valabrègue (1866) Paul Cézanne") -- fine for an author photo, wrong for a
// fictional character. Titles like "Portrait of a Gentleman" or "[Boston
// Lawyers or Clergymen (?)]" mark an anonymous/uncertain sitter and are
// safe; a bare Title Case name (with no such qualifier) usually names a
// specific person.
const GENERIC_SITTER_WORDS = /\b(gentleman|lady|man|woman|figure|sitter|unidentified|unknown|study|sketch|peasant|elderly|young)\b/i;
const FAMOUS_PERSON_DENYLIST =
  /\b(lincoln|gandhi|napoleon|washington|churchill|einstein|shakespeare|beethoven|mozart|darwin|freud|newton|franklin|caesar|cleopatra|victoria|columbus|socrates|aristotle|plato|nelson|wellington|bonaparte|famous)\b/i;

export function looksLikeNamedRealPerson(title: string | null | undefined): boolean {
  if (!title) return false;

  // Normalize unicode dashes (en/em/etc.) to a plain hyphen first: titles like
  // "Self–Portrait ... Edvard Munch" would otherwise dodge both the
  // denylist regex word-boundaries and the bare-name tokenizer below.
  const normalized = title.replace(/[‐-―]/g, '-');

  // A self-portrait's sitter is, by definition, a specific real person -- and
  // typically the artist, who is far more likely to be recognizable than an
  // anonymous museum sitter.
  if (/self[\s-]*portrait/i.test(normalized)) return true;
  if (FAMOUS_PERSON_DENYLIST.test(normalized)) return true;
  if (GENERIC_SITTER_WORDS.test(normalized)) return false;

  const withoutParens = normalized.replace(/\([^)]*\)/g, ' ').trim();

  // "X of Firstname Lastname [Lastname]" -- e.g. "The Children of Prescott
  // Hall Butler" -- names specific real people even though connecting words
  // ("The", "of") keep it out of the bare-name check below. This is also
  // what catches role words that are coincidentally surnames (a "butler
  // portrait" query surfaces paintings of real people named Butler).
  if (/\bof\s+(?:[A-ZÀ-Ý][\wÀ-ÿ'’.-]*\s*){2,4}\b/.test(withoutParens)) return true;

  const words = withoutParens.split(/\s+/).filter(Boolean);
  return words.length >= 2 && words.length <= 5 && words.every(w => /^[A-ZÀ-Ý][\wÀ-ÿ'.,-]*$/.test(w));
}

// Sculptures, busts, coins, and similar 3D/relief objects can't be relied on
// to show a clear, forward-facing face the way a painted/drawn/photographed
// "portrait" almost always does by genre convention.
const UNCLEAR_FACE_WORDS =
  /\b(bust|statue|sculpture|marble|bronze|statuette|figurine|torso|relief|effigy|terracotta|profile|silhouette|medallion|plaque|coin|medal)\b/i;

export function looksLikeUnclearFace(title: string | null | undefined): boolean {
  if (!title) return false;
  return UNCLEAR_FACE_WORDS.test(title);
}

// A role-word query can surface group photos/paintings ("[Boston Lawyers or
// Clergymen (?)]") or works depicting a specific pair ("Mother and Child") --
// both wrong when we need exactly one person.
const MULTIPLE_PEOPLE_WORDS =
  /\b(children|family|group|class|students?|officers?|twins?|brothers?|sisters?|ladies|gentlemen|clergymen|couple|crowd|several|figures|portraits|men|women|boys|girls|soldiers|sailors|servants|friends|siblings)\b/i;

export function looksLikeMultiplePeople(title: string | null | undefined): boolean {
  if (!title) return false;
  if (MULTIPLE_PEOPLE_WORDS.test(title)) return true;
  // "X and Y" -- e.g. "Woman and Baby" -- each half can look like a fine
  // single-sitter title on its own, so the word list above won't catch it.
  return /\band\b/i.test(title.replace(/\([^)]*\)/g, ''));
}

// Vector icon/clipart packs (svgsilh.com, generic "silhouette"/"clipart"
// sets) aren't portraits at all -- flat, often faceless shapes.
const ICON_OR_VECTOR_DOMAINS = ['svgsilh.com'];
const ICON_OR_VECTOR_WORDS = /\b(clipart|icon|vector|silhouette)\b/i;

export function looksLikeIconOrVector(url: string, title: string | null | undefined): boolean {
  if (ICON_OR_VECTOR_DOMAINS.some(domain => url.includes(domain))) return true;
  if (url.toLowerCase().endsWith('.svg')) return true;
  return Boolean(title && ICON_OR_VECTOR_WORDS.test(title));
}

export function isUnsuitableCharacterCandidate(url: string, title: string | null | undefined): boolean {
  return (
    looksLikeNamedRealPerson(title) ||
    looksLikeIconOrVector(url, title) ||
    looksLikeMultiplePeople(title) ||
    looksLikeUnclearFace(title)
  );
}
