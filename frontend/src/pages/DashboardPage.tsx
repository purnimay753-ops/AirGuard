import { HeartPulse } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AqiHero } from '../components/aq/AqiHero';
import { PollutantCards, WeatherCards } from '../components/aq/MetricCards';
import { AqiTrendChart, PollutantChart, RiskTrendChart } from '../components/charts/AirCharts';
import { RecommendationList, RiskBar } from '../components/risk/RiskWidgets';
import { Badge, Card, Disclaimer, EmptyState, ErrorState, PageHeader, Segmented, Skeleton } from '../components/ui';
import { useApp } from '../context/AppContext';
import { useApi } from '../hooks/useApi';
import { useNow } from '../hooks/useNow';
import { airQualityApi, predictionsApi } from '../services/endpoints';
import type { HistoryRange, Prediction } from '../types/api';
import { RISK_CATEGORIES } from '../utils/aqi';
import { timeAgo } from '../utils/format';

const RANGES: { value: HistoryRange; label: string }[] = [
  { value: '24h', label: '24 h' }, { value: '7d', label: '7 days' }, { value: '30d', label: '30 days' },
];

function RiskSummary({ prediction, loading, error, onRetry }: {
  prediction: Prediction | null | undefined; loading: boolean; error: unknown; onRetry: () => void;
}) {
  const now = useNow();
  if (loading) return <Card title="Respiratory risk estimate"><Skeleton className="h-24" /></Card>;
  if (error) return <Card title="Respiratory risk estimate"><ErrorState error={error} onRetry={onRetry} compact /></Card>;
  if (!prediction) {
    return (
      <Card title="Respiratory risk estimate">
        <EmptyState title="No risk estimate yet">
          Complete your <Link to="/profile" className="text-primary hover:underline">health profile</Link> and run an estimate on the{' '}
          <Link to="/health-risk" className="text-primary hover:underline">Health Risk</Link> page.
        </EmptyState>
      </Card>
    );
  }
  const style = RISK_CATEGORIES[prediction.riskCategory];
  return (
    <Card title="Respiratory risk estimate" subtitle={`Model estimate · ${timeAgo(prediction.createdAt, now)}`}
      action={<HeartPulse className="h-5 w-5 text-fg-muted" aria-hidden />}>
      <div className="flex items-end gap-3">
        <span className="text-4xl font-bold leading-none" style={{ color: style.color }}>{Math.round(prediction.riskScore)}</span>
        <span className="pb-0.5 text-sm text-fg-muted">/ 100</span>
        <Badge color={style.color} textColor={style.text} className="mb-1 ml-auto">{style.label} risk</Badge>
      </div>
      <div className="mt-4"><RiskBar score={prediction.riskScore} category={prediction.riskCategory} /></div>
      <p className="mt-3 text-xs text-fg-muted">
        For {prediction.location?.name ?? 'unknown location'} using {prediction.dataSource === 'demo' ? 'demo' : 'live'} data.
        Not a diagnosis.
      </p>
    </Card>
  );
}

export function DashboardPage() {
  const { selectedLocation, dataMode } = useApp();
  const locationId = selectedLocation?.id;
  const [range, setRange] = useState<HistoryRange>('24h');

  const current = useApi((s) => airQualityApi.current(locationId, s), [locationId, dataMode], { pollMs: 60_000 });
  const history = useApi((s) => airQualityApi.history(locationId, range, s), [locationId, dataMode, range], { pollMs: 300_000 });
  const latest = useApi((s) => predictionsApi.latest(s), []);
  const riskHistory = useApi((s) => predictionsApi.history({ limit: 30 }, s), []);
  const tz = selectedLocation?.timezone;

  return (
    <div className="space-y-6">
      <PageHeader title="Dashboard" description={selectedLocation ? `Current conditions in ${selectedLocation.name}` : undefined} />

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2">
          {current.loading ? <Skeleton className="h-40" /> : current.error && !current.data ? (
            <Card><ErrorState error={current.error} onRetry={current.reload} /></Card>
          ) : current.data && <AqiHero data={current.data} />}
        </div>
        <RiskSummary prediction={latest.data} loading={latest.loading} error={latest.error} onRetry={latest.reload} />
      </div>

      {current.data && (
        <>
          <section aria-labelledby="pollutants-heading">
            <h2 id="pollutants-heading" className="mb-3 text-sm font-semibold text-fg-muted">Pollutants (latest reading)</h2>
            <PollutantCards pollutants={current.data.reading.pollutants} />
          </section>
          <section aria-labelledby="weather-heading">
            <h2 id="weather-heading" className="mb-3 text-sm font-semibold text-fg-muted">Weather</h2>
            <WeatherCards weather={current.data.reading.weather} />
          </section>
        </>
      )}

      <div className="grid gap-4 xl:grid-cols-2">
        <Card title="AQI trend" subtitle="Shaded bands show CPCB categories"
          action={<Segmented label="Time range" options={RANGES} value={range} onChange={setRange} />}>
          {history.loading ? <Skeleton className="h-64" /> : history.error ? <ErrorState error={history.error} onRetry={history.reload} compact />
            : <AqiTrendChart points={history.data!.points} range={range} timeZone={tz} />}
        </Card>
        <Card title="Pollutant trends" subtitle="Tap a pollutant to show or hide it">
          {history.loading ? <Skeleton className="h-64" /> : history.error ? <ErrorState error={history.error} onRetry={history.reload} compact />
            : <PollutantChart points={history.data!.points} range={range} timeZone={tz} height={232} />}
        </Card>
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card title="Risk estimate trend" subtitle="Your last 30 estimates">
          {riskHistory.loading ? <Skeleton className="h-48" /> : riskHistory.error ? <ErrorState error={riskHistory.error} onRetry={riskHistory.reload} compact />
            : <RiskTrendChart predictions={riskHistory.data!.predictions} />}
        </Card>
        <Card title="Recommendations" subtitle={latest.data ? latest.data.recommendations.headline : 'Based on your latest estimate'}>
          {latest.data ? <RecommendationList prediction={latest.data} limit={4} /> : (
            <EmptyState title="No recommendations yet">They appear after your first risk estimate.</EmptyState>
          )}
          <Disclaimer className="mt-4" />
        </Card>
      </div>

      {current.data && <p className="text-xs text-fg-muted">{current.data.notice}</p>}
    </div>
  );
}
