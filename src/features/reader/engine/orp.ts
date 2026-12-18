const WORD_CHAR = /[\p{L}\p{N}]/u;

/**
 * Position (in code points) of the optimal recognition point: the letter, slightly left
 * of centre, where the eye recognises a word fastest. Surrounding punctuation such as
 * quotes is ignored when measuring the word.
 */
export function orpIndex(word: string): number {
  const chars = Array.from(word);
  let start = 0;
  while (start < chars.length && !WORD_CHAR.test(chars[start])) start += 1;
  let end = chars.length;
  while (end > start && !WORD_CHAR.test(chars[end - 1])) end -= 1;
  const length = end - start;
  if (length <= 0) return Math.max(0, Math.floor((chars.length - 1) / 2));
  const offset = length <= 1 ? 0 : length <= 5 ? 1 : length <= 9 ? 2 : length <= 13 ? 3 : 4;
  return start + offset;
}

/** Splits a word into [before, focus letter, after] for display. */
export function splitAtOrp(word: string): [string, string, string] {
  const chars = Array.from(word);
  const index = orpIndex(word);
  return [chars.slice(0, index).join(""), chars[index] ?? "", chars.slice(index + 1).join("")];
}
