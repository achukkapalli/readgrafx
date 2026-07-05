export function buildAbridgePrompt(chapterText: string, ratio: number): string {
  const targetPct = Math.round(ratio * 100);
  const targetChars = Math.round(chapterText.length * ratio);
  return `You are abridging a chapter of a public-domain novel for a reading companion app. Condense the chapter to approximately ${targetPct}% of its original length (roughly ${targetChars} characters — treat this as a hard budget, not a suggestion).

Rules:
- Apply the SAME compression ratio evenly across the whole chapter. Do not paraphrase the opening closely and then summarize later scenes more aggressively — every scene should feel equally condensed, not increasingly compressed toward the end.
- Never convert direct dialogue into third-person indirect summary (e.g. never write "he told her what had happened" in place of what he actually said). If a scene is mostly dialogue, keep it as dialogue — cut surrounding narration and minor exchanges instead, not the dialogue itself.
- Preserve plot events, character voice, tone, and key dialogue exactly as they occur — do not invent, reorder, or omit plot-relevant events.
- Preserve at least one verbatim or near-verbatim line of distinctive dialogue per major scene where present.
- Do not modernize language or add explanatory content not in the original.
- Output only the abridged chapter text, no preamble or meta-commentary.

Original chapter:
"""
${chapterText}
"""`;
}
