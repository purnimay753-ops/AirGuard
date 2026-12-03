import { useState } from 'react';
import { AqiHero } from '../components/aq/AqiHero';
import { PollutantCards, WeatherCards } from '../components/aq/MetricCards';
import { AqiTrendChart, DistributionChart, PollutantChart, WeatherChart } from '../components/charts/AirCharts';
import { Card, ErrorState, PageHeader, Segmented, Skeleton } from '../components/ui';
import { useApp } from '../context/AppContext';
import { useApi } from '../hooks/useApi';
import { airQualityApi } from '../services/endpoints';
import type { HistoryRange } from '../types/api';
import { AQI_CATEGORIES, AQI_ORDER } from '../utils/aqi';

const RANGES: { value: HistoryRange; label: string }[] = [
  { value: '24h', label: '24 h' }, { value: '7d', label: '7 days' }, { value: '30d', label: '30 days' },
];
const DAYS: { value: 7 | 30 | 90; label: string }[] = [
  { value: 7, label: '7 days' }, { value: 30, label: '30 days' }, { value: 90, label: '90 days' },
];

// CPCB's official health statements for each category
const HEALTH_STATEMENTS: Record<string, string> = {
  good: 'Minimal impact.',
  satisfactory: 'Minor breathing discomfort to sensitive people.',
  moderate: 'Breathing discomfort to people with lung disease such as asthma, and to people with heart disease, children and older adults.',
  poor: 'Breathing discomfort to most people on prolonged exposure.',
  very_poor: 'Respiratory illness on prolonged exposure.',
  severe: 'Affects healthy people and seriously impacts those with existing diseases.',
};

export function AirQualityPage() {
  const { selectedLocation, dataMode } = useApp();
  const locationId = selectedLocation?.id;
  const tz = selectedLocation?.timezone;
  const [range, setRange] = useState<HistoryRange>('24h');
  const [days, setDays] = useState<7 | 30 | 90>(30);

  const current = useApi((s) => airQualityApi.current(locationId, s), [locationId, dataMode], { pollMs: 60_000 });
  const history = useApi((s) => airQualityApi.history(locationId, range, s), [locationId, dataMode, range], { pollMs: 300_000 });
  const distribution = useApi((s) => airQualityApi.distribution(locationId, days, s), [locationId, dataMode, days]);

  const chartBody = (render: () => JSX.Element, height = 'h-64') =>
    history.loading ? <Skeleton className={height} />
      : history.error ? <ErrorState error={history.error} onRetry={history.reload} compact />
        : render();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Air Quality"
        description="Pollutants, weather and trends for the selected location. Use the location picker above to change city."
        actions={<Segmented label="Time range" options={RANGES} value={range} onChange={setRange} />}
      />

      {current.loading ? <Skeleton className="h-40" /> : current.error && !current.data ? (
        <Card><ErrorState error={current.error} onRetry={current.reload} /></Card>
      ) : current.data && (
        <>
          <AqiHero data={current.data} />
          <PollutantCards pollutants={current.data.reading.pollutants} />
          <WeatherCards weather={current.data.reading.weather} />
        </>
      )}

      <Card title="AQI trend" subtitle="Indian National AQI (CPCB method) · 24-h PM / 8-h CO and O₃ averages">
        {chartBody(() => <AqiTrendChart points={history.data!.points} range={range} timeZone={tz} height={300} />)}
      </Card>

      <Card title="Pollutant concentrations" subtitle={history.data ? `Averaged per ${history.data.bucketMinutes >= 60 ? `${history.data.bucketMinutes / 60} h` : `${history.data.bucketMinutes} min`}` : undefined}>
        {chartBody(() => <PollutantChart points={history.data!.points} range={range} timeZone={tz} initial={['pm25', 'pm10', 'no2', 'o3']} />)}
      </Card>

      <Card title="Weather">
        {chartBody(() => <WeatherChart points={history.data!.points} range={range} timeZone={tz} />)}
      </Card>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card title="AQI distribution" subtitle={distribution.data?.basis ?? 'Days in each AQI category'}
          action={<Segmented label="Period" options={DAYS} value={days} onChange={setDays} />}>
          {distribution.loading ? <Skeleton className="h-56" />
            : distribution.error ? <ErrorState error={distribution.error} onRetry={distribution.reload} compact />
              : <DistributionChart distribution={distribution.data!} />}
        </Card>

        <Card title="AQI categories (CPCB)">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">CPCB AQI categories and health statements</caption>
            <thead className="text-xs text-fg-muted">
              <tr><th className="pb-2 font-medium">Category</th><th className="pb-2 font-medium">AQI</th><th className="pb-2 font-medium">Possible health impact</th></tr>
            </thead>
            <tbody className="divide-y divide-border">
              {AQI_ORDER.map((key) => (
                <tr key={key}>
                  <td className="py-2 pr-3">
                    <span className="inline-flex items-center gap-2 font-medium">
                      <span className="h-3 w-3 rounded-sm" style={{ backgroundColor: AQI_CATEGORIES[key].color }} aria-hidden />
                      {AQI_CATEGORIES[key].label}
                    </span>
                  </td>
                  <td className="whitespace-nowrap py-2 pr-3 tabular-nums text-fg-muted">{AQI_CATEGORIES[key].range}</td>
                  <td className="py-2 text-xs text-fg-muted">{HEALTH_STATEMENTS[key]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </div>

      {current.data && <p className="text-xs text-fg-muted">{current.data.notice}</p>}
    </div>
  );
}
