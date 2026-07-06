export function parseJsonResponse<T>(content: string): T {
  const fenceMatch = content.trim().match(/^```(?:json)?\s*\n([\s\S]*?)\n```$/);
  const jsonText = fenceMatch ? fenceMatch[1] : content;
  return JSON.parse(jsonText.trim());
}
