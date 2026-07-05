export function buildKeyMomentPrompt(chapterChunks: { orderIndex: number; text: string }[]): string {
  const numbered = chapterChunks.map(c => `[${c.orderIndex}] ${c.text}`).join('\n\n');
  return `Below is a chapter from a novel, split into numbered passages. Select the 1 to 3 passages that are the most visually and narratively significant moments to illustrate — moments with strong visual imagery or emotional/plot weight, not just any scene.

Respond as JSON only, an array of objects: [{"orderIndex": number, "justification": "one sentence"}]

Passages:
${numbered}`;
}
