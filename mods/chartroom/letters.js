// Measured in Inter, Helvetica Neue, Arial and San Francisco, as a picture is read in the font at hand.
const SHARES = [[/[\sIijl]/, 0.26], [/[!',.:;ft·()/[\]|]/, 0.33], [/[r{}`-]/, 0.41], [/[17J_aceksvxyz"*]/, 0.55], [/[Mm%@W…—]/, 0.91], [/[GNOQw]/, 0.76], [/[&A-Z]/, 0.69], [/[\u0020-\u024f]/, 0.6],
  [/[іїјІЇΙΪΐίιϊ]/, 0.28], [/[гґѓΊζξτ]/, 0.46], [/[зктухѕќўЈГҐЃέεςγκλνχ]/, 0.56], [/[ДОЦмΘΟπφψ]/, 0.77], [/[ФМЪЂЋфшщыюжњљΜΦΨΩωώΈΉΌΎΏ]/, 0.9], [/[ЖЩЉЊШЮ]/, 1.06], [/[\u0386-\u03ab\u0400-\u042f]/, 0.7], [/[\u0370-\u052f]/, 0.61]];

export const shareOf = (letter) => SHARES.find(([letters]) => letters.test(letter))?.[1] ?? 1;

export const widthOf = (words, size) => Array.from(words).reduce((sum, letter) => sum + shareOf(letter) * size, 0);
