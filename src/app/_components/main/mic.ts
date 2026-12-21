// Which microphone Ramble opens, and how. A Bluetooth headset's mic switches the
// headphones to the narrowband call profile, so the built-in mic is preferred.

/** Raw room audio: whisper hears more of it than of audio gated by the browser. */
export const RAW_AUDIO = {
  echoCancellation: false,
  noiseSuppression: false,
  autoGainControl: false,
} as const;

export type Input = { deviceId: string; label: string };

const BLUETOOTH = /airpods|bluetooth|hands-free/i;

export function isBluetooth(label: string): boolean {
  return BLUETOOTH.test(label);
}

/** The inputs worth offering: Chrome's "default" and "communications" entries repeat a real one. */
export function realInputs(inputs: Input[]): Input[] {
  return inputs.filter(
    (i) => i.deviceId !== "default" && i.deviceId !== "communications",
  );
}

/** The Mac's own microphone: the first input whose label names a built-in mic or a Mac. */
function builtIn(inputs: Input[]): Input | undefined {
  return inputs.find((i) =>
    /built-in|macbook|imac|mac (mini|studio)/i.test(i.label),
  );
}

/**
 * The input to open: the saved choice if it is still plugged in; otherwise the
 * built-in mic when the default is a Bluetooth headset; otherwise the default (null).
 */
export function chooseInput(
  inputs: Input[],
  saved: string | null,
  defaultLabel: string | null,
): Input | null {
  const real = realInputs(inputs);
  const mine = saved === null ? undefined : real.find((i) => i.label === saved);
  if (mine) return mine;
  if (defaultLabel !== null && isBluetooth(defaultLabel)) {
    return builtIn(real) ?? null;
  }
  return null;
}

export function constraintsFor(input: Input | null): MediaStreamConstraints {
  return {
    audio: input
      ? { ...RAW_AUDIO, deviceId: { exact: input.deviceId } }
      : { ...RAW_AUDIO },
  };
}

/** Chrome labels the default as "Default - <name>"; the name is what matters. */
export function cleanLabel(label: string): string {
  return label.replace(/^(default|communications) - /i, "");
}

/** Suffixes Chrome adds to a device label: "(Built-in)", "(Bluetooth)", "(05ac:8103)". */
const CHROME_SUFFIX = /\s*\((?:built-in|bluetooth|[0-9a-f]{4}:[0-9a-f]{4})\)$/i;

/** The name to show, from a label already through `cleanLabel`. */
export function micName(label: string): string {
  return label.replace(CHROME_SUFFIX, "") || label;
}
