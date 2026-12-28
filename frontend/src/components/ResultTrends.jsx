import { lazy, Suspense, useMemo } from "react";

import { showDates } from "../dates.js";
import { findTrends } from "../trends.js";
import { Card } from "./ui.jsx";

// The chart library is large, so it is loaded only when there is something to draw.
const TrendChart = lazy(() => import("./TrendChart.jsx"));

const amount = (point, unit) => `${point.value} ${unit}`.trim();

/** One chart per test, for tests done more than once. The page also lists every result as text. */
const ResultTrends = ({ results }) => {
  const trends = useMemo(() => findTrends(results), [results]);
  if (trends.length === 0) return null;
  return (
    <Card title="Results over time">
      <div className={`grid gap-8 ${trends.length > 1 ? "lg:grid-cols-2" : ""}`}>
        {trends.map(({ key, name, unit, points }) => (
          <figure key={key} className="min-w-0 break-inside-avoid">
            <figcaption>
              <h3 className="font-semibold">{name}{unit && <span className="font-normal text-ink-muted">, {unit}</span>}</h3>
              <p className="text-sm text-ink-muted">
                {amount(points[0], unit)} on {showDates(points[0].date)}, {amount(points.at(-1), unit)} on {showDates(points.at(-1).date)}
              </p>
            </figcaption>
            <div className="mt-3 h-56">
              <Suspense fallback={<p role="status" className="text-sm text-ink-muted">Loading the chart…</p>}>
                <TrendChart points={points} unit={unit} />
              </Suspense>
            </div>
          </figure>
        ))}
      </div>
    </Card>
  );
};

export default ResultTrends;
