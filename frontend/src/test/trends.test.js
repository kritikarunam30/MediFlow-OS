import { expect, it } from "vitest";

import { axisTicks, findTrends } from "../trends.js";

const result = (date, value, name = "Systolic BP", unit = "mmHg") => ({ date, value, name, unit });

it("draws a test from its second day on, oldest first", () => {
  const [trend, ...others] = findTrends([result("2026-12-03", "138"), result("2026-09-25", "148"), result("2026-06-27", "139.5")]);
  expect(others).toEqual([]);
  expect(trend.points.map((point) => point.value)).toEqual([139.5, 148, 138]);
  expect(findTrends([result("2026-12-03", "138")])).toEqual([]);
  expect(findTrends([result("2026-12-03", "138"), result("2026-12-03", "141")])).toEqual([]);
});

it("leaves out what is not a number and never mixes units", () => {
  const trends = findTrends([
    result("2026-12-03", "138/86", "BP"), result("2026-09-25", "148/90", "BP"),
    result("2026-12-03", "5.1", "Glucose", "mmol/L"), result("2026-09-25", "92", "Glucose", "mg/dL"), result("2026-06-27", "95", "Glucose", "mg/dL"),
    result(null, "4", "Glucose", "mmol/L"), result("2026-06-27", null, "Glucose", "mmol/L"),
  ]);
  expect(trends.map((trend) => [trend.name, trend.unit, trend.points.length])).toEqual([["Glucose", "mg/dL", 2]]);
});

it("puts round numbers on the axis", () => {
  expect(axisTicks([162, 138, 144])).toEqual([130, 140, 150, 160, 170]);
  expect(axisTicks([9.8, 11.4])).toEqual([9.5, 10, 10.5, 11, 11.5]);
  expect(axisTicks([0.1, 0.3])).toEqual([0.1, 0.15, 0.2, 0.25, 0.3]);
  for (const flat of [[61, 61], [0, 0], [-2, -2]]) {
    const ticks = axisTicks(flat);
    expect(ticks.length).toBeGreaterThan(1);
    expect(ticks[0] <= flat[0] && flat[0] <= ticks.at(-1)).toBe(true);
  }
});
