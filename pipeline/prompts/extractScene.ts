export function buildSceneExtractionPrompt(chunkText: string, precedingContext: string, knownCharacters: { name: string; description: string }[]): string {
  const characterBlock = knownCharacters.map(c => `- ${c.name}: ${c.description}`).join('\n');
  return `Extract a structured scene description for illustration from the passage below.

Known characters so far:
${characterBlock || '(none yet)'}

Preceding context:
"""
${precedingContext}
"""

Passage to illustrate:
"""
${chunkText}
"""

Respond as JSON only: {"setting": string, "charactersPresent": string[], "mood": string, "keyVisualAction": string, "lighting": string}`;
}
