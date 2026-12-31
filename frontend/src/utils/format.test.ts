import { expect, it } from "vitest";
import { formatBytes, formatChange, formatPercent } from "./format";
import { axisTicks } from "./scale";

it("describes changes in both directions", () => {
  expect(formatChange(10, 5)).toBe("2× faster");
  expect(formatChange(5, 10)).toBe("2× slower");
  expect(formatChange(5, 5)).toBe("No change");
  expect(formatChange(0, 5)).toBe("—");
});

it("formats sizes and shares", () => {
  expect(formatBytes(512)).toBe("512 B");
  expect(formatBytes(3_596_288)).toBe("3.4 MB");
  expect(formatPercent(0.004)).toBe("<1%");
  expect(formatPercent(0)).toBe("0%");
});

it("builds round ticks that cover the maximum", () => {
  expect(axisTicks(12.1)).toEqual([0, 5, 10, 15]);
  expect(axisTicks(0.35)).toEqual([0, 0.1, 0.2, 0.3, 0.4]);
  expect(axisTicks(0)).toEqual([0, 1]);
});
