// Live text: the words heard so far, under the voice visual. The newest are dimmer
// until the next pass hears them too; once listening stops, the transcription
// takes their place, all at full ink. The area holds three lines from the first
// tap, so nothing below it moves as the words come in; older lines leave at the top.
import type { LiveWords } from "@/lib/transcription/partial";

export function LiveText({ words }: { words: LiveWords | null }) {
  const sure = words?.words.slice(0, words.confirmed) ?? [];
  const newest = words?.words.slice(words.confirmed) ?? [];
  return (
    <p className="ms-live">
      <span>
        {sure.join(" ")}
        {sure.length > 0 && newest.length > 0 && " "}
        {newest.length > 0 && (
          <span className="ms-live-new">{newest.join(" ")}</span>
        )}
      </span>
    </p>
  );
}
