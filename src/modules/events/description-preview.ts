/** Preserve markdown whitespace while limiting the preview to the first 500 words. */
export function eventDescriptionPreview(description: string | null): string | null {
  if (!description) return null;
  const words = Array.from(description.matchAll(/[\p{L}\p{N}]+(?:['’\u2010-\u2015-][\p{L}\p{N}]+)*/gu));
  return words.length > 500 ? `${description.slice(0, words[500].index).trimEnd()}…` : null;
}
