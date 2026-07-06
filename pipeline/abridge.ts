import Groq from 'groq-sdk';
import { buildAbridgePrompt } from './prompts/abridge';
import { createChatCompletionWithRetry } from './lib/groqRetry';

const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });
const MODEL = 'meta-llama/llama-4-scout-17b-16e-instruct';

// ~4 chars/token. Keeps prompt + max_tokens comfortably under the smallest
// free-tier TPM limit observed in practice (llama-3.3-70b-versatile
// on_demand: 12,000 TPM) even though we've since moved to Scout's 30,000 TPM
// tier -- a single chapter with no paragraph breaks (e.g. The Yellow
// Wallpaper) can still exceed a single request's budget.
const MAX_CHARS_PER_CALL = 20000;

function groupByBudget(pieces: string[], maxChars: number, joiner: string): string[] {
  const groups: string[] = [];
  let current = '';
  for (const piece of pieces) {
    const candidate = current ? `${current}${joiner}${piece}` : piece;
    if (candidate.length > maxChars && current) {
      groups.push(current);
      current = piece;
    } else {
      current = candidate;
    }
  }
  if (current) groups.push(current);
  return groups;
}

function splitOversizedText(text: string, maxChars: number): string[] {
  const paragraphs = text.split(/\n{2,}/);
  return groupByBudget(paragraphs, maxChars, '\n\n').flatMap(section => {
    if (section.length <= maxChars) return [section];
    const sentences = section.split(/(?<=[.!?])\s+/);
    return groupByBudget(sentences, maxChars, ' ');
  });
}

async function abridgeSingleCall(text: string, ratio: number): Promise<string> {
  const completion = await createChatCompletionWithRetry(groq, {
    model: MODEL,
    max_tokens: 4096,
    messages: [{ role: 'user', content: buildAbridgePrompt(text, ratio) }],
  });
  const content = completion.choices[0]?.message?.content;
  if (!content) throw new Error('Unexpected empty response from abridging call');
  return content.trim();
}

export async function abridgeChapter(chapterText: string, ratio: number): Promise<string> {
  if (chapterText.length <= MAX_CHARS_PER_CALL) {
    return abridgeSingleCall(chapterText, ratio);
  }

  const sections = splitOversizedText(chapterText, MAX_CHARS_PER_CALL);
  const abridgedSections: string[] = [];
  for (const section of sections) {
    abridgedSections.push(await abridgeSingleCall(section, ratio));
  }
  return abridgedSections.join('\n\n');
}
