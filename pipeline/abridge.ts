import Groq from 'groq-sdk';
import { buildAbridgePrompt } from './prompts/abridge';

const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });

export async function abridgeChapter(chapterText: string, ratio: number): Promise<string> {
  const completion = await groq.chat.completions.create({
    model: 'llama-3.3-70b-versatile',
    max_tokens: 4096,
    messages: [{ role: 'user', content: buildAbridgePrompt(chapterText, ratio) }],
  });
  const content = completion.choices[0]?.message?.content;
  if (!content) throw new Error('Unexpected empty response from abridging call');
  return content.trim();
}
