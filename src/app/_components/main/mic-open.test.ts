// Which microphone openMicrophone opens, and in what order, with a scripted browser.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  chooseMicrophone,
  releaseMicrophone,
  watchMicrophone,
  type MicInfo,
} from "./audio";

const devices = (labelled: boolean) =>
  [
    ["default", "Default - AirPods Pro"],
    ["pods", "AirPods Pro"],
    ["mac", "MacBook Pro Microphone (Built-in)"],
  ].map(([deviceId, label]) => ({
    kind: "audioinput",
    deviceId,
    label: labelled ? label! : "",
  }));

let opened: (string | undefined)[];
let failFor: string | null;
let saved: string | null;

const track = (label: string) => ({
  label,
  readyState: "live",
  stop() {},
});

/** A browser whose input labels are known (`labelled`) or appear once a mic is open. */
function install(labelled: boolean) {
  opened = [];
  vi.stubGlobal("navigator", {
    mediaDevices: {
      enumerateDevices: async () => devices(labelled || opened.length > 0),
      getUserMedia: async (c: { audio: { deviceId?: { exact: string } } }) => {
        const id = c.audio.deviceId?.exact;
        opened.push(id);
        if (id !== undefined && id === failFor) throw new Error("busy");
        const label =
          id === "mac" ? "MacBook Pro Microphone (Built-in)" : "AirPods Pro";
        return {
          getAudioTracks: () => [track(label)],
          getTracks: () => [track(label)],
        };
      },
    },
  });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init?: { method?: string }) =>
      init?.method === "POST"
        ? new Response(null, { status: 204 })
        : Response.json({ choice: saved }),
    ),
  );
}

let latest: MicInfo | null = null;
let unwatch: () => void = () => {};
beforeEach(() => {
  failFor = null;
  saved = null;
  latest = null;
  unwatch = watchMicrophone((i) => (latest = i));
});
afterEach(() => {
  unwatch();
  releaseMicrophone();
  vi.unstubAllGlobals();
});

describe("opening the microphone", () => {
  it("opens the built-in mic straight away when labels are known", async () => {
    install(true);
    await chooseMicrophone(null);
    expect(opened).toEqual(["mac"]); // the AirPods aren't opened
    expect(latest?.inUse).toBe("MacBook Pro Microphone (Built-in)");
  });

  it("opens the default once to learn its label before permission", async () => {
    install(false);
    await chooseMicrophone(null);
    // the default (AirPods) once, unlabelled; then the built-in mic it found
    expect(opened).toEqual([undefined, "mac"]);
    expect(latest?.inUse).toBe("MacBook Pro Microphone (Built-in)");
  });

  it("says so when the chosen device won't open, by the name the panel shows", async () => {
    install(true);
    failFor = "mac";
    await chooseMicrophone(null);
    expect(latest?.problem).toBe("Couldn't open MacBook Pro Microphone.");
  });

  it("reopens at once on a choice and reports the result", async () => {
    install(true);
    saved = "AirPods Pro";
    await chooseMicrophone("AirPods Pro");
    expect(opened).toEqual(["pods"]);
    expect(latest?.inUse).toBe("AirPods Pro");
  });
});
