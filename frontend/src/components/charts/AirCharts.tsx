import { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ReferenceArea,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { Distribution, HistoryPoint, HistoryRange, PredictionSummary } from '../../types/api';
import { AQI_BANDS, AQI_CATEGORIES, categoryForAqi, POLLUTANTS, RISK_CATEGORIES } from '../../utils/aqi';
import { chartTick, formatDateTime } from '../../utils/format';
import { cx, EmptyState } from '../ui';

const tooltipLabel = (timeZone?: string) => (value: unknown) => formatDateTime(String(value), timeZone);

function NoData() {
  return <EmptyState title="No data for this period yet">Data appears here as readings are collected.</EmptyState>;
}

// ---------------------------------------------------------------------------
// AQI trend with CPCB category bands in the background
// ---------------------------------------------------------------------------
export function AqiTrendChart({ points, range, timeZone, height = 260 }: {
  points: HistoryPoint[]; range: HistoryRange; timeZone?: string; height?: number;
}) {
  const data = points.filter((p) => p.aqi !== null);
  if (data.length === 0) return <NoData />;
  const max = Math.max(...data.map((p) => p.aqi!));
  const top = Math.min(500, Math.max(100, Math.ceil((max + 20) / 50) * 50));

  return (
    <div className="chart-fg">
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={data} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
        {AQI_BANDS.filter((b) => b.from < top).map((b) => (
          <ReferenceArea key={b.key} y1={b.from} y2={Math.min(b.to, top)} fill={AQI_CATEGORIES[b.key].color}
            fillOpacity={0.09} stroke="none" ifOverflow="hidden" />
        ))}
        <CartesianGrid strokeDasharray="3 3" vertical={false} />
        <XAxis dataKey="time" tickFormatter={(v) => chartTick(v, range, timeZone)} minTickGap={32} tickLine={false} />
        <YAxis domain={[0, top]} ticks={[0, 50, 100, 200, 300, 400, 500].filter((t) => t <= top)} tickLine={false} axisLine={false} width={44} />
        <Tooltip
          labelFormatter={tooltipLabel(timeZone)}
          formatter={(value: number) => [`${value} (${AQI_CATEGORIES[categoryForAqi(value)].label})`, 'AQI']}
        />
        <Line type="monotone" dataKey="aqi" stroke="currentColor" strokeWidth={2} dot={false} isAnimationActive={false} />
      </LineChart>
    </ResponsiveContainer>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Pollutant trends: toggle series; CO on its own axis (mg/m³)
// ---------------------------------------------------------------------------
export function PollutantChart({ points, range, timeZone, height = 280, initial = ['pm25', 'pm10'] }: {
  points: HistoryPoint[]; range: HistoryRange; timeZone?: string; height?: number; initial?: string[];
}) {
  const [active, setActive] = useState<string[]>(initial);
  const toggle = (key: string) =>
    setActive((prev) => (prev.includes(key) ? (prev.length > 1 ? prev.filter((k) => k !== key) : prev) : [...prev, key]));
  const showsCo = active.includes('co');

  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-1.5" role="group" aria-label="Pollutants shown">
        {POLLUTANTS.map((p) => {
          const on = active.includes(p.key);
          return (
            <button
              key={p.key}
              onClick={() => toggle(p.key)}
              aria-pressed={on}
              className={cx('inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors',
                on ? 'border-transparent bg-surface-2 text-fg' : 'border-border text-fg-muted hover:text-fg')}
            >
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: on ? p.color : 'transparent', boxShadow: `inset 0 0 0 1.5px ${p.color}` }} />
              {p.label}
            </button>
          );
        })}
      </div>
      <p className="mb-1 flex justify-between text-[11px] text-fg-muted">
        <span>µg/m³</span>{showsCo && <span>CO mg/m³</span>}
      </p>
      {points.length === 0 ? <NoData /> : (
        <ResponsiveContainer width="100%" height={height}>
          <LineChart data={points} margin={{ top: 8, right: showsCo ? 0 : 12, left: -12, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="time" tickFormatter={(v) => chartTick(v, range, timeZone)} minTickGap={32} tickLine={false} />
            <YAxis yAxisId="ug" tickLine={false} axisLine={false} width={48} />
            {showsCo && <YAxis yAxisId="mg" orientation="right" tickLine={false} axisLine={false} width={44} />}
            <Tooltip labelFormatter={tooltipLabel(timeZone)}
              formatter={(value: number, name: string) => {
                const meta = POLLUTANTS.find((p) => p.label === name);
                return [`${value} ${meta?.unit ?? ''}`, name];
              }} />
            {POLLUTANTS.filter((p) => active.includes(p.key)).map((p) => (
              <Line key={p.key} yAxisId={p.key === 'co' ? 'mg' : 'ug'} type="monotone" dataKey={p.key} name={p.label}
                stroke={p.color} strokeWidth={2} dot={false} isAnimationActive={false} connectNulls />
            ))}
          </LineChart>
        </ResponsiveContainer>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Weather: temperature & humidity (dual axis) + wind
// ---------------------------------------------------------------------------
export function WeatherChart({ points, range, timeZone }: { points: HistoryPoint[]; range: HistoryRange; timeZone?: string }) {
  if (points.length === 0) return <NoData />;
  const tick = (v: string) => chartTick(v, range, timeZone);
  return (
    <div className="space-y-4">
      <ResponsiveContainer width="100%" height={220}>
        <LineChart data={points} margin={{ top: 8, right: 0, left: -12, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey="time" tickFormatter={tick} minTickGap={32} tickLine={false} />
          <YAxis yAxisId="t" tickLine={false} axisLine={false} width={44} unit="°" />
          <YAxis yAxisId="h" orientation="right" domain={[0, 100]} tickLine={false} axisLine={false} width={40} unit="%" />
          <Tooltip labelFormatter={tooltipLabel(timeZone)} />
          <Legend verticalAlign="top" height={28} iconType="plainline" />
          <Line yAxisId="t" type="monotone" dataKey="temperatureC" name="Temperature (°C)" stroke="#ef4444" strokeWidth={2} dot={false} isAnimationActive={false} connectNulls />
          <Line yAxisId="h" type="monotone" dataKey="humidityPct" name="Humidity (%)" stroke="#3b82f6" strokeWidth={2} dot={false} isAnimationActive={false} connectNulls />
        </LineChart>
      </ResponsiveContainer>
      <p className="-mb-2 text-[11px] text-fg-muted">Wind speed (m/s)</p>
      <ResponsiveContainer width="100%" height={140}>
        <AreaChart data={points} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey="time" tickFormatter={tick} minTickGap={32} tickLine={false} />
          <YAxis tickLine={false} axisLine={false} width={44} />
          <Tooltip labelFormatter={tooltipLabel(timeZone)} />
          <Area type="monotone" dataKey="windSpeedMs" name="Wind (m/s)" stroke="#14b8a6" fill="#14b8a6" fillOpacity={0.15} strokeWidth={2} isAnimationActive={false} connectNulls />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

// ---------------------------------------------------------------------------
// How many days fell in each AQI category
// ---------------------------------------------------------------------------
export function DistributionChart({ distribution }: { distribution: Distribution }) {
  if (distribution.totalDays === 0) return <NoData />;
  return (
    <ResponsiveContainer width="100%" height={240}>
      <BarChart data={distribution.categories} layout="vertical" margin={{ top: 0, right: 40, left: 8, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" horizontal={false} />
        <XAxis type="number" allowDecimals={false} tickLine={false} axisLine={false} />
        <YAxis type="category" dataKey="label" width={92} tickLine={false} axisLine={false} />
        <Tooltip formatter={(value: number, _n, item) => [`${value} days (${item.payload.percentage}%)`, 'Days']}
 />
        <Bar dataKey="days" radius={[0, 4, 4, 0]} isAnimationActive={false}
          label={{ position: 'right', fontSize: 12}}>
          {distribution.categories.map((c) => <Cell key={c.key} fill={AQI_CATEGORIES[c.key].color} />)}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

// ---------------------------------------------------------------------------
// Risk score over time (from prediction history)
// ---------------------------------------------------------------------------
export function RiskTrendChart({ predictions, height = 200 }: { predictions: PredictionSummary[]; height?: number }) {
  const data = useMemo(() => [...predictions].reverse().map((p) => ({ time: p.createdAt, score: p.riskScore })), [predictions]);
  if (data.length === 0) return <NoData />;
  // Show times when every estimate is from the same day, dates otherwise.
  const sameDay = new Set(data.map((d) => new Date(d.time).toDateString())).size === 1;
  const tick = (v: string) => sameDay
    ? new Date(v).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })
    : new Date(v).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  const bands: [number, number, keyof typeof RISK_CATEGORIES][] = [[0, 30, 'low'], [30, 60, 'moderate'], [60, 80, 'high'], [80, 100, 'very_high']];
  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={data} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
        {bands.map(([y1, y2, key]) => (
          <ReferenceArea key={key} y1={y1} y2={y2} fill={RISK_CATEGORIES[key].color} fillOpacity={0.08} stroke="none" />
        ))}
        <CartesianGrid strokeDasharray="3 3" vertical={false} />
        <XAxis dataKey="time" tickFormatter={tick} minTickGap={24} tickLine={false} />
        <YAxis domain={[0, 100]} ticks={[0, 30, 60, 80, 100]} tickLine={false} axisLine={false} width={40} />
        <Tooltip labelFormatter={(v) => formatDateTime(String(v))} formatter={(v: number) => [v, 'Risk score']} />
        <Line type="monotone" dataKey="score" stroke="#14a394" strokeWidth={2} dot={{ r: 3 }} isAnimationActive={false} />
      </LineChart>
    </ResponsiveContainer>
  );
}
