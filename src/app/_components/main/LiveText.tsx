// Live text: the words heard so far, under the voice visual. A word is dimmer until
// the next pass hears it too; once listening stops, the transcription takes their
// place, all at full ink. The area holds three lines from the first tap, newest at
// the bottom, so nothing below it moves; older lines leave at the top.
import type { LiveWords } from "@/lib/transcription/partial";

/** Neighbouring words that are both heard twice, or both new, go in one run. */
function runs({ words, sure }: LiveWords) {
  const out: { sure: boolean; text: string }[] = [];
  words.forEach((word, i) => {
    const last = out[out.length - 1];
    if (last && last.sure === sure[i]) last.text += ` ${word}`;
    else out.push({ sure: sure[i] ?? false, text: word });
  });
  return out;
}

export function LiveText({ words }: { words: LiveWords | null }) {
  return (
    <p className="ms-live">
      <span>
        {words &&
          runs(words).map((run, i) => (
            <span key={i} className={run.sure ? undefined : "ms-live-new"}>
              {i > 0 && " "}
              {run.text}
            </span>
          ))}
      </span>
    </p>
  );
}
