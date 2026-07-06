import Groq from 'groq-sdk';
import { buildKeyMomentPrompt } from './prompts/selectKeyMoments';
import { parseJsonResponse } from './lib/parseJsonResponse';
import { createChatCompletionWithRetry } from './lib/groqRetry';

const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });

type ChunkInput = { id: string; orderIndex: number; text: string };

export async function selectKeyMoments(chunks: ChunkInput[]): Promise<{ chunkId: string; justification: string }[]> {
  const prompt = buildKeyMomentPrompt(chunks.map(c => ({ orderIndex: c.orderIndex, text: c.text })));
  const completion = await createChatCompletionWithRetry(groq, {
    model: 'meta-llama/llama-4-scout-17b-16e-instruct',
    max_tokens: 1024,
    messages: [{ role: 'user', content: prompt }],
  });
  const content = completion.choices[0]?.message?.content;
  if (!content) throw new Error('Unexpected empty response from key-moment selection call');

  const parsed = parseJsonResponse<{ orderIndex: number; justification: string }[]>(content);
  const byOrderIndex = new Map(chunks.map(c => [c.orderIndex, c.id]));
  return parsed.map(p => ({ chunkId: byOrderIndex.get(p.orderIndex)!, justification: p.justification }));
}
