import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { showDates } from "../dates.js";
import { axisTicks } from "../trends.js";

const LINE = "#00705e";
const TICK = { fontSize: 12, fill: "#475569" };

const Reading = ({ active, payload, unit }) =>
  active && payload?.length ? (
    <div className="rounded-lg border border-line bg-white px-3 py-2 text-sm shadow-md print:hidden">
      <p className="font-semibold">{`${payload[0].payload.value} ${unit}`}</p>
      <p className="text-ink-muted">{showDates(payload[0].payload.date)}</p>
    </div>
  ) : null;

/** One test over time. Dates are spaced by the real gaps between them, and only the latest value is written out. */
const TrendChart = ({ points, unit }) => {
  const ticks = axisTicks(points.map((point) => point.value));
  return (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart data={points} margin={{ left: -12, right: 44, top: 8, bottom: 0 }} accessibilityLayer>
        <CartesianGrid stroke="#e2e8f0" vertical={false} />
        <XAxis dataKey="time" type="number" scale="time" domain={["dataMin", "dataMax"]} ticks={points.map((point) => point.time)} interval="preserveStartEnd"
          minTickGap={28} tickMargin={8} tick={TICK} tickLine={false} axisLine={{ stroke: "#cbd5e1" }} tickFormatter={(time) => showDates(new Date(time).toISOString().slice(0, 10))} />
        <YAxis domain={[ticks[0], ticks.at(-1)]} ticks={ticks} tick={TICK} tickLine={false} axisLine={false} />
        <Tooltip content={<Reading unit={unit} />} cursor={{ stroke: "#7c8ba1", className: "print:hidden" }} />
        <Line type="linear" dataKey="value" stroke={LINE} strokeWidth={2} isAnimationActive={false}
          dot={{ r: 5, fill: LINE, stroke: "#ffffff", strokeWidth: 2 }} activeDot={{ r: 6, fill: LINE, stroke: "#ffffff", strokeWidth: 2 }}
          label={({ x, y, index, value }) =>
            index === points.length - 1 ? <text key="latest" x={x + 10} y={y} dy={4} fontSize={13} fontWeight={600} fill="#0f172a">{value}</text> : <g key={index} />} />
      </LineChart>
    </ResponsiveContainer>
  );
};

export default TrendChart;
