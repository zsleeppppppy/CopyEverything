import { describe, it, expect } from "vitest";
import { toPixel, bounds } from "./editor";

describe("image coordinates", () => {
  const rect = { x: 20, y: 70, width: 300, height: 150 };
  it("uses intrinsic pixels on a scaled preview", () => {
    expect(toPixel(rect, 1200, 600, { x: 170, y: 145 })).toEqual({
      x: 600,
      y: 300,
    });
    expect(toPixel(rect, 1200, 600, { x: 15, y: 265 })).toEqual({
      x: 0,
      y: 599,
    });
  });
  it("includes both endpoints even when dragging backwards", () => {
    expect(bounds({ x: 30, y: 12 }, { x: 4, y: 10 })).toEqual({
      x: 4,
      y: 10,
      width: 27,
      height: 3,
    });
    expect(bounds({ x: 0, y: 0 }, { x: 0, y: 0 })).toEqual({
      x: 0,
      y: 0,
      width: 1,
      height: 1,
    });
  });
});
