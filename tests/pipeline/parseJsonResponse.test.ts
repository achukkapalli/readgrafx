import { describe, it, expect } from 'vitest';
import { parseJsonResponse } from '../../pipeline/lib/parseJsonResponse';

describe('parseJsonResponse', () => {
  it('parses plain JSON with no fence', () => {
    expect(parseJsonResponse('[{"name":"Dr. Jekyll"}]')).toEqual([{ name: 'Dr. Jekyll' }]);
  });

  it('strips a ```json fenced block', () => {
    expect(parseJsonResponse('```json\n[]\n```')).toEqual([]);
  });

  it('strips a plain ``` fenced block with no language tag', () => {
    expect(parseJsonResponse('```\n{"setting":"a room"}\n```')).toEqual({ setting: 'a room' });
  });
});
