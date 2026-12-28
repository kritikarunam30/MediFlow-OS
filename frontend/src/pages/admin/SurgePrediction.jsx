import { useCallback, useMemo, useState } from "react";
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import LoadState from "../../components/LoadState.jsx";
import PageHeader from "../../components/PageHeader.jsx";
import SampleNotice from "../../components/SampleNotice.jsx";
import { Alert, Card, Choice } from "../../components/ui.jsx";
import { showDates, showDay } from "../../dates.js";
import useLoad from "../../hooks/useLoad.js";
import { getSurgeForecast } from "../../api/index.js";

const SurgePrediction = () => {
  const [selectedDays, setSelectedDays] = useState(7);
  const request = useCallback(() => getSurgeForecast(selectedDays), [selectedDays]);
  const { data: forecast, error, loading, reload } = useLoad(request);

  const chartData = useMemo(() => {
    if (!forecast) return [];
    return forecast.dates.map((date, index) => ({
      date,
      predicted: forecast.predicted[index],
      range: [forecast.lower[index], forecast.upper[index]],
      reason: forecast.why.days[index],
    }));
  }, [forecast]);

  const peakDay = useMemo(() => {
    if (!forecast) return null;
    const maxIndex = forecast.predicted.indexOf(Math.max(...forecast.predicted));
    return {
      date: forecast.dates[maxIndex],
      value: forecast.predicted[maxIndex],
      exceedsThreshold: forecast.predicted[maxIndex] > forecast.threshold,
    };
  }, [forecast]);

  return (
    <div className="space-y-6">
      <PageHeader title="Surge Forecast" subtitle="How many patients to expect each day." />
      <SampleNotice>
        This forecast is a real time-series model (Prophet) trained on generated patient counts, not hospital data.
      </SampleNotice>

      <LoadState loading={loading} error={error} onRetry={reload} hasData={!!forecast}>
        {peakDay && (
          <Alert tone={peakDay.exceedsThreshold ? "error" : "success"}>
            <p className="text-base font-semibold">
              {peakDay.exceedsThreshold ? "Surge expected" : "No surge expected"} in the next {forecast.dates.length} days
            </p>
            <p className="mt-1">
              The busiest day is {showDay(peakDay.date)}, with about {Math.round(peakDay.value)} patients. The surge level is {forecast.threshold}.
              {peakDay.exceedsThreshold && " Schedule more staff and open the overflow ward."}
            </p>
          </Alert>
        )}

        {forecast && (
          <Card title="Why these numbers">
            <ul className="space-y-2">
              {forecast.why.summary.map((reason) => <li key={reason}>{showDates(reason)}</li>)}
            </ul>
            <p className="mt-3 text-sm text-ink-muted">
              The model knows the days of the week and the growth so far. It cannot foresee an outbreak, an accident or a public holiday.
            </p>
          </Card>
        )}

        <Card
          title="Patients per day"
          action={
            <Choice label="Forecast length" value={selectedDays} onChange={setSelectedDays} disabled={loading}
              options={[7, 14, 30].map((days) => ({ id: days, label: `${days} days` }))} />
          }
        >
          <div className="h-[340px]">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={chartData} margin={{ left: -16, right: 8, top: 8 }}>
                <CartesianGrid stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="date" tick={{ fontSize: 12, fill: "#475569" }} tickFormatter={(date) => showDates(date).replace(/ \d{4}$/, "")} minTickGap={16} />
                <YAxis tick={{ fontSize: 12, fill: "#475569" }} />
                <Tooltip contentStyle={{ maxWidth: 260, whiteSpace: "normal" }}
                  labelFormatter={(date, [point] = []) => (
                    <>
                      <span className="font-semibold">{showDay(String(date))}</span>
                      {point?.payload.reason && <span className="block text-sm text-ink-muted">{point.payload.reason}.</span>}
                    </>
                  )}
                  formatter={(value) => (Array.isArray(value) ? value.map(Math.round).join(" to ") : Math.round(value))} />
                <ReferenceLine y={forecast?.threshold ?? 120} stroke="#b91c1c" strokeDasharray="4 4"
                  label={{ value: "Surge level", position: "insideTopRight", fill: "#b91c1c", fontSize: 12 }} />
                <Area type="monotone" dataKey="range" name="Likely range (95%)" stroke="none" fill="#00705e" fillOpacity={0.15} isAnimationActive={false} />
                <Line type="monotone" dataKey="predicted" name="Expected" stroke="#00705e" strokeWidth={2} dot={{ fill: "#00705e", r: 3 }} isAnimationActive={false} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
          <p className="mt-3 text-sm text-ink-muted">
            The line is the expected number and the shaded area the likely range. {forecast?.model_info?.model_type}, trained{" "}
            {showDates(forecast?.model_info?.last_trained)} on {forecast?.model_info?.training_days} days of synthetic data.
          </p>
        </Card>
      </LoadState>
    </div>
  );
};

export default SurgePrediction;
