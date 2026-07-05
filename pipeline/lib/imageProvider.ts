import { GoogleGenAI } from '@google/genai';

const ai = new GoogleGenAI({ apiKey: process.env.IMAGE_API_KEY });

export async function generateImage(prompt: string): Promise<{ imageBuffer: Buffer; providerResponse: unknown }> {
  const interaction = await ai.interactions.create({
    model: 'gemini-3.1-flash-image',
    input: prompt,
  });
  const outputImage = interaction.output_image;
  if (!outputImage?.data) throw new Error('Image generation failed: no output_image in interaction response');
  return { imageBuffer: Buffer.from(outputImage.data, 'base64'), providerResponse: interaction };
}
