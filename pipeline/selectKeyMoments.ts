import Groq from 'groq-sdk';
import { buildKeyMomentPrompt } from './prompts/selectKeyMoments';
import { createJsonChatCompletion } from './lib/groqRetry';

const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });

type ChunkInput = { id: string; orderIndex: number; text: string };

export async function selectKeyMoments(chunks: ChunkInput[]): Promise<{ chunkId: string; justification: string }[]> {
  const prompt = buildKeyMomentPrompt(chunks.map(c => ({ orderIndex: c.orderIndex, text: c.text })));
  const parsed = await createJsonChatCompletion<{ orderIndex: number; justification: string }[]>(groq, {
    model: 'meta-llama/llama-4-scout-17b-16e-instruct',
    max_tokens: 1024,
    messages: [{ role: 'user', content: prompt }],
  });
  const byOrderIndex = new Map(chunks.map(c => [c.orderIndex, c.id]));
  return parsed.map(p => ({ chunkId: byOrderIndex.get(p.orderIndex)!, justification: p.justification }));
}
