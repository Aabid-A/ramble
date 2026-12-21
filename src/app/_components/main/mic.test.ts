import { describe, expect, it } from "vitest";

import {
  chooseInput,
  constraintsFor,
  isBluetooth,
  micName,
  RAW_AUDIO,
} from "./mic";

const builtIn = { deviceId: "a", label: "MacBook Pro Microphone (Built-in)" };
const pods = { deviceId: "b", label: "AirPods Pro" };
const usb = { deviceId: "c", label: "USB Mic" };

describe("isBluetooth", () => {
  it.each(["AirPods Pro", "Bluetooth Headset", "Jabra Hands-Free"])("%s", (l) =>
    expect(isBluetooth(l)).toBe(true),
  );
  it("is false for a built-in mic", () =>
    expect(isBluetooth(builtIn.label)).toBe(false));
});

describe("chooseInput", () => {
  it("picks the built-in mic when the default is a Bluetooth headset", () => {
    expect(chooseInput([builtIn, pods], null, pods.label)).toEqual(builtIn);
  });
  it("lets a saved choice win", () => {
    expect(chooseInput([builtIn, pods, usb], usb.label, pods.label)).toEqual(
      usb,
    );
  });
  it("ignores a saved choice that is no longer there", () => {
    expect(chooseInput([builtIn, pods], "Gone", pods.label)).toEqual(builtIn);
  });
  it("keeps the default when it is not Bluetooth", () => {
    expect(chooseInput([builtIn, usb], null, usb.label)).toBeNull();
  });
  it("keeps the default when there is no built-in mic", () => {
    expect(chooseInput([pods, usb], null, pods.label)).toBeNull();
  });
});

describe("constraintsFor", () => {
  it("turns the browser's voice processing off", () => {
    expect(constraintsFor(null).audio).toMatchObject(RAW_AUDIO);
    expect(RAW_AUDIO).toEqual({
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
    });
  });
  it("opens the chosen device exactly", () => {
    expect(constraintsFor(builtIn).audio).toMatchObject({
      deviceId: { exact: "a" },
    });
  });
});

describe("micName", () => {
  it("shows the name without what Chrome adds", () => {
    expect(micName("MacBook Pro Microphone (Built-in)")).toBe(
      "MacBook Pro Microphone",
    );
    expect(micName("AirPods Pro (Bluetooth)")).toBe("AirPods Pro");
    expect(micName("USB Mic (1)")).toBe("USB Mic (1)");
    expect(micName("USB Mic (2)")).toBe("USB Mic (2)");
    expect(micName("USB Mic (05ac:8103)")).toBe("USB Mic");
    expect(micName("Studio Mic")).toBe("Studio Mic");
  });
});
