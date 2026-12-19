# Transcription: how whisper turns audio into text

Ramble records the owner in the browser, sends the audio to the Mac, and
whisper.cpp turns it into words with timings. Nothing leaves the machine.

## The path of one ramble

```mermaid
flowchart LR
    REC["Browser recording<br/>(webm or mp4)"] --> FF["ffmpeg<br/>16 kHz mono WAV"]
    FF --> MEL["Log-mel<br/>spectrogram"]
    MEL --> ENC["Encoder<br/>(audio features)"]
    PROMPT["Prompt from the<br/>vocabulary"] --> DEC
    ENC --> DEC["Decoder<br/>picks one token at a time"]
    DEC --> OUT["Text with<br/>per-word timings"]
```

1. **Convert.** Whisper was trained on 16 kHz mono audio, so `ffmpeg` resamples
   whatever the browser recorded to exactly that.
2. **Log-mel spectrogram.** The sound is cut into 25 ms windows, each turned
   into how much energy sits in each pitch band. Bands follow the mel scale,
   which spaces them the way human hearing does, and energy is on a log scale
   like loudness. The result is a picture: time across, pitch up.
3. **Encoder.** A transformer reads that picture, in 30-second pieces, and
   produces a feature for each moment: what sounds are there.
4. **Decoder.** A second transformer writes the text one token at a time. Each
   token is chosen from the encoder's features and the tokens so far. Special
   timestamp tokens in the stream give the timings.
5. **The prompt is a bias.** Before the first token, the decoder is shown the
   prompt as if it were text said just before. Words in it, such as repo names,
   nicknames and words the owner has corrected, become likelier than a
   similar-sounding common word. It does not force them: it nudges.

## Per-word timings

`whisper-cli` runs with one word per segment (`-ml 1 -sow`), so its JSON gives a
start and end for every word. Ramble joins punctuation to the word before it.

## Model and speed

The model is `large-v3-turbo`, quantised (`ggml-large-v3-turbo-q5_0.bin`).
Accuracy comes before speed, so Ramble keeps it even if ramble to drafts is
slower than the 8-second goal.

## Kept audio

The audio is saved before whisper runs and stays until the ramble is filed or
dropped. If whisper is missing or fails, "try again" runs the same audio again.
