import { describe, it, expect, vi } from 'vitest';

vi.mock('@google/genai', () => {
  class MockGoogleGenAI {
    interactions = {
      create: vi.fn().mockResolvedValue({
        output_image: { data: Buffer.from('fake-image-bytes').toString('base64') },
      }),
    };
  }
  return { GoogleGenAI: MockGoogleGenAI };
});

import { generateImage } from '../../pipeline/lib/imageProvider';

describe('generateImage', () => {
  it('returns image bytes decoded from the interaction response', async () => {
    const result = await generateImage('a watercolor illustration of a foggy London street');
    expect(result.imageBuffer.toString()).toBe('fake-image-bytes');
    expect(result.providerResponse).toHaveProperty('output_image');
  });
});
