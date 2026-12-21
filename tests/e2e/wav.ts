// What the faked speech route sends.

/** A mono PCM WAV with room for `bytes` of samples after its 44-byte header. */
function pcm(rate: number, bits: 8 | 16, bytes: number): Buffer {
  const b = Buffer.alloc(44 + bytes, bits === 8 ? 128 : 0);
  const block = bits / 8;
  b.write("RIFF", 0);
  b.writeUInt32LE(36 + bytes, 4);
  b.write("WAVEfmt ", 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24);
  b.writeUInt32LE(rate * block, 28);
  b.writeUInt16LE(block, 32);
  b.writeUInt16LE(bits, 34);
  b.write("data", 36);
  b.writeUInt32LE(bytes, 40);
  return b;
}

/** A valid, very short WAV: what `say` would send, minus the voice. */
export function wav(): Buffer {
  return pcm(8000, 8, 400);
}

/** A silent WAV of `seconds`: speech that stays "being spoken" long enough to assert on. */
export function longWav(seconds: number): Buffer {
  return pcm(8000, 8, 8000 * seconds);
}

/** A loud 440 Hz tone, 2 s of 16-bit mono WAV: a fake microphone Ramble hears. */
export function tone(): Buffer {
  const rate = 48000;
  const samples = rate * 2;
  const b = pcm(rate, 16, samples * 2);
  for (let i = 0; i < samples; i++) {
    const v = Math.round(12000 * Math.sin((2 * Math.PI * 440 * i) / rate));
    b.writeInt16LE(v, 44 + i * 2);
  }
  return b;
}
