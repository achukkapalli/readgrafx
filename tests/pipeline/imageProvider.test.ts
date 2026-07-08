import { describe, it, expect, vi } from 'vitest';

vi.mock('openai', () => {
  class MockOpenAI {
    images = {
      generate: vi.fn().mockResolvedValue({
        data: [{ b64_json: Buffer.from('fake-image-bytes').toString('base64') }],
      }),
    };
  }
  return { __esModule: true, default: MockOpenAI };
});

import { generateImage } from '../../pipeline/lib/imageProvider';

describe('generateImage', () => {
  it('returns image bytes decoded from the OpenAI response', async () => {
    const result = await generateImage('a watercolor illustration of a foggy London street');
    expect(result.imageBuffer.toString()).toBe('fake-image-bytes');
    expect(result.providerResponse).toHaveProperty('data');
  });
});
