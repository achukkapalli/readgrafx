export function buildCharacterExtractionPrompt(textSoFar: string, currentChunkText: string): string {
  return `You are reading a novel sequentially and have only seen the text below so far (nothing after it exists yet for this task).

Text seen so far:
"""
${textSoFar}
"""

New passage just read:
"""
${currentChunkText}
"""

List every named character who appears for the FIRST TIME in the new passage (not mentioned earlier). For each, give a visual description (age, build, hair, clothing, distinguishing features) inferred only from text seen so far, including the new passage.

Respond with ONLY a JSON array -- no explanation, no reasoning, no preamble, not even one sentence of commentary before or after it. If no new named character appears, your entire response must be exactly: []

Format: [{"name": string, "description": string}]`;
}
