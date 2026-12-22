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
import { AlertTriangle } from "lucide-react";

import LoadState from "../../components/LoadState.jsx";
import Navbar from "../../components/Navbar.jsx";
import SampleNotice from "../../components/SampleNotice.jsx";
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
    }));
  }, [forecast]);

  const isHighSurge = useMemo(() => {
    if (!forecast) return false;
    return forecast.predicted.some((value) => value > forecast.threshold);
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
    <div className="space-y-8">
      <Navbar title="Surge Forecast" subtitle="Demand Prediction" />

      <SampleNotice>
        This forecast is a real time-series model (Prophet) trained on generated patient counts, not hospital data.
      </SampleNotice>

      <LoadState loading={loading} error={error} onRetry={reload} hasData={!!forecast}>
      <div className="space-y-8">

      {isHighSurge && (
        <div className="bg-red-50 border border-red-200 text-red-700 rounded-2xl p-4">
          High surge expected in the next {selectedDays} days. Prepare staffing and beds.
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-2xl p-6">
        <div className="flex gap-2 mb-6">
          {[7, 14, 30].map((days) => (
            <button
              key={days}
              onClick={() => setSelectedDays(days)}
              disabled={loading}
              className={`px-4 py-2 rounded-lg text-sm font-medium transition ${
                selectedDays === days
                  ? "bg-blue-600 text-white"
                  : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              } ${loading ? "opacity-50 cursor-not-allowed" : ""}`}
            >
              {days} Days
            </button>
          ))}
        </div>

        <div className="h-[360px]">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={chartData}>
              <CartesianGrid strokeDasharray="4 4" />
              <XAxis dataKey="date" tick={{ fontSize: 11 }} />
              <YAxis />
              <Tooltip />
              <ReferenceLine
                y={forecast?.threshold ?? 120}
                stroke="#ef4444"
                strokeDasharray="4 4"
                label={{ value: "Surge Threshold", position: "insideTopRight", fill: "#ef4444" }}
              />
              <Area type="monotone" dataKey="range" name="95% range" stroke="none" fill="#93c5fd" fillOpacity={0.3} />
              <Line
                type="monotone"
                dataKey="predicted"
                stroke="#2563eb"
                strokeWidth={2}
                dot={{ fill: "#2563eb", r: 3 }}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </div>

      {peakDay && (
        <div
          className={`rounded-2xl p-6 border-2 ${
            peakDay.exceedsThreshold
              ? "bg-red-50 border-red-300"
              : "bg-green-50 border-green-300"
          }`}
        >
          <div className="flex items-start gap-4">
            {peakDay.exceedsThreshold && (
              <AlertTriangle className="h-6 w-6 text-red-600 flex-shrink-0 mt-1" />
            )}
            <div className="flex-1">
              <h3
                className={`text-lg font-semibold mb-2 ${
                  peakDay.exceedsThreshold ? "text-red-900" : "text-green-900"
                }`}
              >
                {peakDay.exceedsThreshold ? "Peak Day Alert" : "No Surge Predicted"}
              </h3>
              {peakDay.exceedsThreshold ? (
                <div className="space-y-2">
                  <p className="text-red-800">
                    <span className="font-semibold">Date:</span> {peakDay.date}
                  </p>
                  <p className="text-red-800">
                    <span className="font-semibold">Predicted Count:</span> {peakDay.value}
                  </p>
                  <p className="text-red-800 mt-3">
                    <span className="font-semibold">Recommended:</span> Schedule additional staff
                    and open overflow ward.
                  </p>
                </div>
              ) : (
                <p className="text-green-800">
                  No surge days predicted in this window. Current capacity is sufficient.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      <p className="text-center text-xs text-slate-600">
        {forecast?.model_info?.model_type} · trained {forecast?.model_info?.last_trained} on{" "}
        {forecast?.model_info?.training_days} days of synthetic data
      </p>
      </div>
      </LoadState>
    </div>
  );
};

export default SurgePrediction;
