// Live text: the words heard so far, under the voice visual. The newest are dimmer
// until the next pass hears them too; once listening stops, the transcription
// takes their place, all at full ink.
import type { LiveWords } from "@/lib/transcription/partial";

/** A long ramble shows only its newest words, so the controls below stay put. */
const SHOWN_WORDS = 30;

export function LiveText({ words }: { words: LiveWords }) {
  const from = Math.max(0, words.words.length - SHOWN_WORDS);
  const sure = words.words.slice(from, Math.max(from, words.confirmed));
  const newest = words.words.slice(Math.max(from, words.confirmed));
  return (
    <p className="ms-live">
      {from > 0 && "… "}
      {sure.join(" ")}
      {sure.length > 0 && newest.length > 0 && " "}
      {newest.length > 0 && (
        <span className="ms-live-new">{newest.join(" ")}</span>
      )}
    </p>
  );
}
