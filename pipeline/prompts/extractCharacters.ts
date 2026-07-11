export function buildCharacterExtractionPrompt(textSoFar: string, currentChunkText: string, roster: string[]): string {
  return `You are reading a novel sequentially and have only seen the text below so far (nothing after it exists yet for this task).

Text seen so far:
"""
${textSoFar}
"""

New passage just read:
"""
${currentChunkText}
"""

The main cast of this book is: ${JSON.stringify(roster)}

List every name from that main-cast list who appears for the FIRST TIME in the new passage (not mentioned in the text seen so far). Ignore any other named character not on that list. For each, write a 2-3 sentence description that would make a reader curious about this character -- their personality, role, and what drives them. Only mention appearance if the text gives something vivid or distinctive. Ground everything in what the character does or their relationships to others -- never write "not mentioned" or invent unstated physical traits.

Respond with ONLY a JSON array -- no explanation, no reasoning, no preamble, not even one sentence of commentary before or after it. If no main-cast character from the list appears for the first time in the new passage, your entire response must be exactly: []

Format: [{"name": string, "description": string}]`;
}
