import OpenAI from 'openai';

const openai = new OpenAI({ apiKey: process.env.IMAGE_API_KEY });

export async function generateImage(prompt: string): Promise<{ imageBuffer: Buffer; providerResponse: unknown }> {
  const result = await openai.images.generate({
    model: 'gpt-image-2',
    prompt,
  });
  const b64 = result.data?.[0]?.b64_json;
  if (!b64) throw new Error('Image generation failed: no b64_json in response');
  return { imageBuffer: Buffer.from(b64, 'base64'), providerResponse: result };
}
