import Groq from 'groq-sdk';
import { buildSceneExtractionPrompt } from './prompts/extractScene';
import { createJsonChatCompletion } from './lib/groqRetry';

const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });

export type SceneJson = { setting: string; charactersPresent: string[]; mood: string; keyVisualAction: string; lighting: string };

export async function extractScene(chunkText: string, precedingContext: string, knownCharacters: { name: string; description: string }[]): Promise<SceneJson> {
  return createJsonChatCompletion<SceneJson>(groq, {
    model: 'meta-llama/llama-4-scout-17b-16e-instruct',
    max_tokens: 512,
    messages: [{ role: 'user', content: buildSceneExtractionPrompt(chunkText, precedingContext, knownCharacters) }],
  });
}
