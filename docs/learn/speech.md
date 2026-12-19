# Speech: text to voice on the Mac

Ramble talks back to the owner. It does not play text directly. It renders each
sentence to an audio file on the Mac, then the browser plays that file. The
voice visual moves with the audio the browser is playing, so it shows Ramble's
real speech.

## The path of one sentence

```mermaid
flowchart LR
    S["Sentence<br/>(text)"] --> SAY["macOS say<br/>writes AIFF"]
    SAY --> AUD["afconvert<br/>AIFF to WAV"]
    AUD --> WA["Web Audio<br/>decodes and plays"]
    WA --> VIS["Voice visual<br/>moves with the sound"]
```

1. **Sentence.** Ramble has one sentence to say, such as "Filed 3."
2. **`say`.** macOS's built-in speech tool turns the text into speech and writes
   it to a file. `say` writes AIFF, which browsers do not play.
3. **Audio.** `afconvert`, also built into macOS, converts the AIFF to WAV,
   which every browser plays.
4. **Web Audio.** The page fetches the WAV and decodes it with the Web Audio API.
5. **Voice visual.** The page plays the decoded audio. The voice visual is built
   in a later task; it will read the sound as it plays, so it moves with the speech.

## Why render one sentence at a time

The route renders one sentence per request. Whether the first sentence is ready
before the rest are rendered is not measured yet, because no page calls the
route yet.

## Where the code lives

- `src/lib/speech/speech.ts` holds the interface, `Speech.speak(sentence)`, and
  its typed error, `SpeechError`. Callers depend only on this.
- `src/lib/speech/say.ts` is the one implementation. It runs `say` and
  `afconvert` with `execFile` and an argument array. The sentence is always a
  separate argument, never part of a shell string, so no text can run as a
  command.
- `src/app/api/speech/` is the route. `POST /api/speech` with
  `{"sentence": "..."}` returns the WAV for that one sentence.

The route always uses the system voice for now, because Ramble has no settings
yet (issue #19). `createSaySpeech` already takes a `voice` option, so settings can
pass the voice in once they exist.

## Replacing the voice later

The rest of Ramble calls `Speech.speak`. A neural voice is another implementation
of the same interface, returning the same kind of audio. Nothing outside
`src/lib/speech/` changes.

## When it fails

`say` or `afconvert` that cannot finish gives a `SpeechError` with the code
`say-failed` or `convert-failed`. The error keeps the original cause. Each call
has a 20-second timeout, but a killed process is not tested yet. A missing
program gets a message saying to run Ramble on the Mac. The route answers with
HTTP 500 and that message. A sentence that is empty or longer than 2000
characters gives `invalid-sentence` and HTTP 400.

A voice name from settings that starts with `-` gives `invalid-voice` and HTTP
500. The voice comes from settings, not the request, so a bad value is a server
configuration fault. `say` is not run.

Removing the temporary folder is best effort. If it fails, the audio or the
error from the step above is still returned, and the folder is left behind.
