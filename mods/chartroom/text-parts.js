// Linux takes no program argument of 128 KiB or more, and a letter takes up to three bytes.
export const ARGUMENT_LENGTH = 42 * 1024;

export function partsOf(text, length) {
  const parts = [];
  for (let at = 0; at < text.length; ) {
    let end = Math.min(text.length, at + length);
    if (/[\ud800-\udbff]/.test(text[end - 1]) && end < text.length) end += 1;
    parts.push(text.slice(at, end));
    at = end;
  }
  return parts;
}

const countOf = (text, letters) => text.match(letters)?.length ?? 0;
// The two halves of an emoji count as three bytes each here, and take four together.
export const mostBytesOf = (text) => text.length + countOf(text, /[\u0080-\uffff]/g) + countOf(text, /[\u0800-\uffff]/g);
