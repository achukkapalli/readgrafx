export function buildCastListPrompt(fullBookText: string): string {
  return `You have read the entire book below.

Full text:
"""
${fullBookText}
"""

List only the MAIN characters -- protagonists, antagonists, and other characters central and recurring throughout the story. Do not include minor or one-scene characters.

If a main character is a first-person narrator who is never given a proper name anywhere in the text, use the exact string "The Narrator" for them instead of inventing a name.

Respond with ONLY a JSON array of strings -- no explanation, no reasoning, no preamble, not even one sentence of commentary before or after it. If there is no clear main cast, your entire response must be exactly: []

Format: [string, ...]`;
}
