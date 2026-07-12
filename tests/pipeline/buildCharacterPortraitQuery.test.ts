// tests/pipeline/buildCharacterPortraitQuery.test.ts
import { describe, it, expect } from 'vitest';
import { buildCharacterPortraitQuery } from '../../pipeline/sourceImages';

describe('buildCharacterPortraitQuery', () => {
  it('extracts a known occupation/role word from the description', () => {
    expect(buildCharacterPortraitQuery('Mr. Utterson', 'Mr. Utterson is a rugged and serious lawyer with a reserved demeanor.')).toBe('lawyer portrait');
    expect(buildCharacterPortraitQuery('Poole', "As the butler of Dr. Jekyll's house, Poole seems diligent.")).toBe('butler portrait');
  });

  it('falls back to a role inferred from the name\'s title when no known word is in the description', () => {
    expect(buildCharacterPortraitQuery('Dr. Jekyll', 'Appears to have a significant relationship with Mr. Utterson.')).toBe('doctor portrait');
    expect(buildCharacterPortraitQuery('Mr. Enfield', 'A distant kinsman of Mr. Utterson, sharing long walks together.')).toBe('gentleman portrait');
    expect(buildCharacterPortraitQuery('Mrs. Reed', 'A stern woman who raised the orphaned child without warmth.')).toBe('lady portrait');
  });

  it('falls back to a generic "person portrait" when there is no title and no known role word', () => {
    expect(buildCharacterPortraitQuery('Jennie', "Jennie's personality and role in the story are yet to be revealed.")).toBe('person portrait');
  });
});
