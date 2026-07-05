import Groq from 'groq-sdk';
import { buildSceneExtractionPrompt } from './prompts/extractScene';

const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });

export type SceneJson = { setting: string; charactersPresent: string[]; mood: string; keyVisualAction: string; lighting: string };

export async function extractScene(chunkText: string, precedingContext: string, knownCharacters: { name: string; description: string }[]): Promise<SceneJson> {
  const completion = await groq.chat.completions.create({
    model: 'llama-3.3-70b-versatile',
    max_tokens: 512,
    messages: [{ role: 'user', content: buildSceneExtractionPrompt(chunkText, precedingContext, knownCharacters) }],
  });
  const content = completion.choices[0]?.message?.content;
  if (!content) throw new Error('Unexpected empty response from scene extraction call');
  return JSON.parse(content);
}
