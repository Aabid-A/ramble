// Number words as whisper writes them, shared by command parsing ("drop number
// two") and issue matching ("issue one hundred and forty five").

/** One to ten: the words a command's item numbers use. */
export const NUMBER_WORDS: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
};

/** What whisper writes for a number said aloud, where a number is expected. */
export const NUMBER_HOMOPHONES: Record<string, number> = {
  won: 1,
  to: 2,
  too: 2,
  for: 4,
};

const TEENS: Record<string, number> = {
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
};

const TENS: Record<string, number> = {
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
};

function belowHundred(words: string[], i: number): number | null {
  const word = words[i];
  if (word === undefined) return null;
  if (/^\d+$/.test(word)) return Number(word);
  const small = NUMBER_WORDS[word] ?? TEENS[word];
  if (small !== undefined) return small;
  const tens = TENS[word];
  if (tens === undefined) return null;
  const unit = NUMBER_WORDS[words[i + 1] ?? ""];
  return tens + (unit !== undefined && unit < 10 ? unit : 0);
}

/**
 * The number spoken from `words[i]` on, or null: "12", "twelve", "forty two",
 * "one hundred and forty six", "a hundred". `words` are lower case.
 */
export function readNumber(words: string[], i: number): number | null {
  const word = words[i];
  const hundreds = word === "a" ? 1 : NUMBER_WORDS[word ?? ""];
  if (hundreds !== undefined && hundreds < 10 && words[i + 1] === "hundred") {
    const rest = words[i + 2] === "and" ? i + 3 : i + 2;
    return hundreds * 100 + (belowHundred(words, rest) ?? 0);
  }
  return belowHundred(words, i);
}
