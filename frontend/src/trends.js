const isNumber = (value) => /^-?\d+(\.\d+)?$/.test(String(value ?? "").trim());

/**
 * Tests with numbers from at least two days, oldest result first, ready to draw.
 * Results in another unit are another line: 5 mmol/L and 90 mg/dL cannot share an axis.
 */
export const findTrends = (results) => {
  const groups = new Map();
  for (const { name, value, unit, date } of results) {
    if (!date || !isNumber(value)) continue;
    const key = `${name}|${unit ?? ""}`;
    if (!groups.has(key)) groups.set(key, { key, name, unit: unit ?? "", points: [] });
    groups.get(key).points.push({ date, time: Date.parse(date), value: Number(value) });
  }
  return [...groups.values()]
    .map((trend) => ({ ...trend, points: trend.points.reverse().sort((a, b) => a.time - b.time) }))
    .filter(({ points }) => points.length > 1 && points[0].time !== points.at(-1).time);
};

/** Round numbers for the axis, such as 130, 140, 150, that reach from below the lowest value to above the highest. */
export const axisTicks = (values) => {
  const [low, high] = [Math.min(...values), Math.max(...values)];
  const rough = (high - low || Math.abs(high) || 1) / 4;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].find((size) => size * power >= rough) * power;
  const first = Math.floor(low / step);
  const count = Math.max(1, Math.ceil(high / step) - first);
  return Array.from({ length: count + 1 }, (_, index) => Number(((first + index) * step).toPrecision(12)));
};
