import { describe, expect, it } from "vitest";

import { bufferSize } from "./lifecycle";

describe("bufferSize", () => {
  it("never passes the pixel-ratio cap on a fractional box", () => {
    // a canvas 830.9 x 612.4 CSS pixels on a 2x screen: rounding would give 1662 x 1225
    const drawn = { width: 830.9, height: 612.4 };
    const buffer = bufferSize(drawn, 2, 2);
    expect(buffer.width / drawn.width).toBeLessThanOrEqual(2);
    expect(buffer.height / drawn.height).toBeLessThanOrEqual(2);
    expect(buffer).toEqual({ width: 1661, height: 1224, dpr: 2 });
  });

  it("caps a 3x screen at the limit", () => {
    expect(bufferSize({ width: 300.5, height: 200 }, 3, 2)).toEqual({
      width: 601,
      height: 400,
      dpr: 2,
    });
  });

  it("keeps a whole box exact", () => {
    expect(bufferSize({ width: 520, height: 383 }, 1, 2)).toEqual({
      width: 520,
      height: 383,
      dpr: 1,
    });
  });
});
