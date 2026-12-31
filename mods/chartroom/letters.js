// Measured in Inter, Helvetica Neue, Arial and San Francisco, as a picture is read in the font at hand.
const SHARES = [[/[\sIijl]/, 0.26], [/[!',.:;ft·()/[\]|]/, 0.33], [/[r{}`-]/, 0.41], [/[17J_aceksvxyz"*]/, 0.55], [/[Mm%@W…—]/, 0.91], [/[GNOQw]/, 0.76], [/[&A-Z]/, 0.69], [/[\u0020-\u024f]/, 0.6],
  [/[іїјІЇΙΪΐίιϊ]/, 0.28], [/[гґѓΊζξτ]/, 0.46], [/[зктухѕќўЈГҐЃέεςγκλνχ]/, 0.56], [/[ДОЦмΘΟπφψ]/, 0.77], [/[ФМЪЂЋфшщыюжњљΜΦΨΩωώΈΉΌΎΏ]/, 0.9], [/[ЖЩЉЊШЮ]/, 1.06], [/[\u0386-\u03ab\u0400-\u042f]/, 0.7], [/[\u0370-\u052f]/, 0.61]];

export const shareOf = (letter) => SHARES.find(([letters]) => letters.test(letter))?.[1] ?? 1;

export const widthOf = (words, size) => Array.from(words).reduce((sum, letter) => sum + shareOf(letter) * size, 0);

const WIDE = "\\u3000-\\u30ff\\u31f0-\\u31ff\\u3400-\\u4dbf\\u4e00-\\u9fff\\uf900-\\ufaff\\uff00-\\uff9f\\u{20000}-\\u{3ffff}";
const OPENING = "（［｛「『【〈《〔";
const CLOSING = "、。，．：；！？）］｝」』】〉》〕・ー々ぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮヵヶ";
const WIDE_LETTER = new RegExp(`[${WIDE}]`, "gu");
// Chinese and Japanese have no spaces: a line may end between any two letters, but not before a mark that closes or after one that opens.
const PIECE = new RegExp(`[${OPENING}“‘]*(?![${OPENING}${CLOSING}])[${WIDE}][${CLOSING}”’…—,.:;!?)]*|[${OPENING}]*[^${WIDE}]+[${CLOSING}]*|.`, "gu");

export const wideLettersIn = (words) => words.match(WIDE_LETTER)?.length ?? 0;

// The words of a text, each with what stands before it on the same line.
export function piecesOf(words) {
  return words.split(/\s+/).filter(Boolean).flatMap((word) => (wideLettersIn(word) ? word.match(PIECE) : [word]).map((piece, index) => ({ piece, before: index ? "" : " " })));
}
