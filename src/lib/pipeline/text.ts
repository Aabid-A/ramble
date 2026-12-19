// Word-level helpers the stages share: normalising, stemming, edit distance
// and a sound-alike code.

/** Lower-case letters and digits only: "Air-Mouse," → "airmouse". */
export function compact(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]/g, "");
}

/** Lower-case words, punctuation dropped; "airmouse's" → "airmouses". */
export function wordsOf(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[’']/g, "")
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

/** Words common enough in speech to say nothing about a repo or an issue. */
export const stopWords = new Set(
  (
    "a an the and or but so if then than that this these those it its it's is are was were be been " +
    "being am do does did done to of in on at by for from with without into onto about as up down " +
    "out over under again just really very too also not no yes i me my we our you your he she they " +
    "them their there here what which who when where why how can could should would will shall may " +
    "might must have has had get got make made want need needs like some any all more most other " +
    "one two three thing things stuff lot bit maybe actually basically okay ok right well now new " +
    "add fix change use way let lets go going gonna wanna kind sort"
  ).split(" "),
);

/**
 * Seed words too generic to point at one repo: software words that turn up in
 * any ramble ("issue", "page", "commit") even when a repo's glossary defines them.
 */
export const genericSeeds = new Set(
  (
    "issue issues repo repos pr update updates draft drafts history focus stage page pages app " +
    "apps web website site code commit job term node worker frame preview paused test tests bug " +
    "feature screen data config public main readme docs doc build run"
  ).split(" "),
);

/** First letter upper case: the start of a sentence or segment. */
export function capitalise(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Two decimals, the precision scores are shown and compared at. */
export function round(n: number): number {
  return Math.round(n * 100) / 100;
}

/** A light stem so "papers", "paper" and "highlighting", "highlight" meet. */
export function stem(word: string): string {
  if (word.length <= 4) return word;
  for (const ending of ["ing", "ed", "es", "s"]) {
    if (word.endsWith(ending) && word.length - ending.length >= 4) {
      return word.slice(0, -ending.length);
    }
  }
  return word;
}

function levenshtein(a: string, b: string): number {
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    for (let j = 1; j <= b.length; j++) {
      current[j] = Math.min(
        previous[j] + 1,
        current[j - 1] + 1,
        previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
    previous = current;
  }
  return previous[b.length];
}

/** 1 for the same text, 0 for nothing in common. */
export function similarity(a: string, b: string): number {
  const longest = Math.max(a.length, b.length);
  return longest === 0 ? 1 : 1 - levenshtein(a, b) / longest;
}

/**
 * A sound-alike code in the spirit of Metaphone: spellings that sound the same
 * get the same code. "airmouse" and "air moose" → "ARMS"; "herdr" and
 * "herder" → "HRDR". It keeps the first letter, maps letter groups to one
 * sound, then drops vowels, h, w and y and collapses repeats.
 */
export function soundCode(text: string): string {
  let word = text.toLowerCase().replace(/[^a-z]/g, "");
  if (!word) return "";
  word = word
    .replace(/^kn/, "n")
    .replace(/^wr/, "r")
    .replace(/x/g, "ks")
    .replace(/ph/g, "f")
    .replace(/ck/g, "k")
    .replace(/(sh|sch|ch)/g, "X")
    .replace(/th/g, "0")
    .replace(/dg/g, "j")
    .replace(/gh/g, "")
    .replace(/c(?=[eiy])/g, "s")
    .replace(/[cq]/g, "k")
    .replace(/z/g, "s")
    .replace(/v/g, "f");
  const [first, ...rest] = word;
  const consonants = rest.filter((letter) => !"aeiouyhw".includes(letter));
  let code = first;
  for (const letter of consonants) {
    if (code[code.length - 1] !== letter) code += letter;
  }
  return code.toUpperCase();
}
