import { Download, X } from 'lucide-react';
import { useState } from 'react';
import { AqiTrendChart, RiskTrendChart } from '../components/charts/AirCharts';
import { Badge, Button, Card, EmptyState, ErrorState, PageHeader, Segmented, Skeleton } from '../components/ui';
import { SelectField } from '../components/ui/Form';
import { useApp } from '../context/AppContext';
import { useApi } from '../hooks/useApi';
import { errorMessage } from '../services/api';
import { airQualityApi, PredictionHistoryFilters, predictionsApi } from '../services/endpoints';
import type { AqiCategory, PredictionSummary, RiskCategory } from '../types/api';
import { AQI_CATEGORIES, AQI_ORDER, categoryForAqi, RISK_CATEGORIES, RISK_ORDER } from '../utils/aqi';
import { formatDate, formatDateTime, formatNumber } from '../utils/format';
import { downloadCsv } from '../utils/events';

const PAGE_SIZE = 20;
type Tab = 'estimates' | 'air';

interface Filters {
  from: string;
  to: string;
  locationId: number | '';
  aqiCategory: AqiCategory | '';
  riskCategory: RiskCategory | '';
}
const NO_FILTERS: Filters = { from: '', to: '', locationId: '', aqiCategory: '', riskCategory: '' };

const toQuery = (f: Filters): PredictionHistoryFilters => ({
  from: f.from || undefined,
  to: f.to || undefined,
  locationId: f.locationId || undefined,
  aqiCategory: f.aqiCategory || undefined,
  riskCategory: f.riskCategory || undefined,
});

function EstimatesHistory() {
  const { locations } = useApp();
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [page, setPage] = useState(0);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const query = toQuery(filters);
  const result = useApi((s) => predictionsApi.history({ ...query, limit: PAGE_SIZE, offset: page * PAGE_SIZE }, s),
    [JSON.stringify(query), page]);
  const trend = useApi((s) => predictionsApi.history({ ...query, limit: 100 }, s), [JSON.stringify(query)]);

  const update = <K extends keyof Filters>(key: K, value: Filters[K]) => {
    setFilters((f) => ({ ...f, [key]: value }));
    setPage(0);
  };
  const total = result.data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const active = JSON.stringify(filters) !== JSON.stringify(NO_FILTERS);

  async function exportCsv() {
    setExporting(true);
    setExportError(null);
    try {
      const rows: PredictionSummary[] = [];
      for (let offset = 0; offset < total; offset += 100) {
        rows.push(...(await predictionsApi.history({ ...query, limit: 100, offset })).predictions);
      }
      downloadCsv(`airguard-risk-history-${new Date().toISOString().slice(0, 10)}.csv`,
        ['Date', 'Location', 'Data source', 'AQI', 'PM2.5 (µg/m³, 24-h)', 'Risk category', 'Risk score', 'Model version'],
        rows.map((p) => [p.createdAt, p.location?.name ?? '', p.dataSource, p.aqi, p.pm25, p.riskCategoryLabel, p.riskScore, p.modelVersion]));
    } catch (err) {
      setExportError(errorMessage(err));
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="space-y-4">
      <Card>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <label htmlFor="from" className="label">From</label>
            <input id="from" type="date" className="input" value={filters.from} max={filters.to || undefined} onChange={(e) => update('from', e.target.value)} />
          </div>
          <div>
            <label htmlFor="to" className="label">To</label>
            <input id="to" type="date" className="input" value={filters.to} min={filters.from || undefined} onChange={(e) => update('to', e.target.value)} />
          </div>
          <SelectField label="Location" name="loc" value={filters.locationId} onChange={(v) => update('locationId', v)}
            options={[{ value: '' as const, label: 'All locations' }, ...locations.map((l) => ({ value: l.id, label: l.name }))] as { value: number | ''; label: string }[]} />
          <SelectField label="AQI category" name="aqicat" value={filters.aqiCategory} onChange={(v) => update('aqiCategory', v)}
            options={[{ value: '' as const, label: 'Any' }, ...AQI_ORDER.map((k) => ({ value: k, label: AQI_CATEGORIES[k].label }))] as { value: AqiCategory | ''; label: string }[]} />
          <SelectField label="Risk category" name="riskcat" value={filters.riskCategory} onChange={(v) => update('riskCategory', v)}
            options={[{ value: '' as const, label: 'Any' }, ...RISK_ORDER.map((k) => ({ value: k, label: RISK_CATEGORIES[k].label }))] as { value: RiskCategory | ''; label: string }[]} />
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="text-sm text-fg-muted">{total} estimate{total === 1 ? '' : 's'}</span>
          {active && <Button variant="ghost" onClick={() => { setFilters(NO_FILTERS); setPage(0); }} icon={<X className="h-4 w-4" />}>Clear filters</Button>}
          <Button variant="secondary" className="ml-auto" onClick={exportCsv} loading={exporting} disabled={total === 0} icon={<Download className="h-4 w-4" />}>
            Export CSV
          </Button>
          {exportError && <span role="alert" className="text-sm text-danger">{exportError}</span>}
        </div>
      </Card>

      <Card title="Risk score trend" subtitle="Up to 100 most recent estimates matching the filters">
        {trend.loading ? <Skeleton className="h-48" /> : trend.error ? <ErrorState error={trend.error} onRetry={trend.reload} compact />
          : <RiskTrendChart predictions={trend.data!.predictions} />}
      </Card>

      <Card className="overflow-hidden p-0 sm:p-0">
        {result.loading ? <div className="p-5"><Skeleton className="h-64" /></div>
          : result.error ? <ErrorState error={result.error} onRetry={result.reload} />
            : result.data!.predictions.length === 0 ? (
              <EmptyState title={active ? 'No estimates match these filters' : 'No estimates yet'}>
                {active ? 'Try widening the date range or clearing a filter.' : 'Run your first estimate on the Health Risk page.'}
              </EmptyState>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] text-left text-sm">
                  <caption className="sr-only">Risk estimate history</caption>
                  <thead className="border-b border-border bg-surface-2 text-xs text-fg-muted">
                    <tr>
                      <th scope="col" className="px-4 py-2.5 font-medium">Date</th>
                      <th scope="col" className="px-4 py-2.5 font-medium">Location</th>
                      <th scope="col" className="px-4 py-2.5 text-right font-medium">AQI</th>
                      <th scope="col" className="px-4 py-2.5 text-right font-medium">PM2.5 (µg/m³)</th>
                      <th scope="col" className="px-4 py-2.5 font-medium">Risk</th>
                      <th scope="col" className="px-4 py-2.5 text-right font-medium">Risk score</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {result.data!.predictions.map((p) => {
                      const aqiCat = p.aqi === null ? null : categoryForAqi(p.aqi);
                      const risk = RISK_CATEGORIES[p.riskCategory];
                      return (
                        <tr key={p.id} className="hover:bg-surface-2/60">
                          <td className="whitespace-nowrap px-4 py-2.5">{formatDateTime(p.createdAt)}
                            {p.dataSource === 'demo' && <Badge className="ml-2 bg-warning/15 text-warning">DEMO</Badge>}</td>
                          <td className="px-4 py-2.5">{p.location?.name ?? '—'}</td>
                          <td className="px-4 py-2.5 text-right tabular-nums">
                            <span className="inline-flex items-center gap-1.5">
                              {aqiCat && <span className="h-2 w-2 rounded-full" style={{ backgroundColor: AQI_CATEGORIES[aqiCat].color }} title={AQI_CATEGORIES[aqiCat].label} />}
                              {formatNumber(p.aqi)}
                            </span>
                          </td>
                          <td className="px-4 py-2.5 text-right tabular-nums">{formatNumber(p.pm25)}</td>
                          <td className="px-4 py-2.5"><Badge color={risk.color} textColor={risk.text}>{risk.label}</Badge></td>
                          <td className="px-4 py-2.5 text-right font-medium tabular-nums">{p.riskScore.toFixed(1)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
        {total > PAGE_SIZE && (
          <div className="flex items-center justify-between border-t border-border px-4 py-2.5 text-sm">
            <Button variant="secondary" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>Previous</Button>
            <span className="text-fg-muted">Page {page + 1} of {pages}</span>
            <Button variant="secondary" disabled={page + 1 >= pages} onClick={() => setPage((p) => p + 1)}>Next</Button>
          </div>
        )}
      </Card>
    </div>
  );
}

function AirHistory() {
  const { selectedLocation, dataMode } = useApp();
  const [days, setDays] = useState<7 | 30 | 90>(30);
  const [category, setCategory] = useState<AqiCategory | ''>('');
  const data = useApi((s) => airQualityApi.distribution(selectedLocation?.id, days, s), [selectedLocation?.id, dataMode, days]);
  const trend = useApi((s) => airQualityApi.history(selectedLocation?.id, '30d', s), [selectedLocation?.id, dataMode]);
  const rows = (data.data?.daily ?? []).filter((d) => !category || d.category === category).slice().reverse();

  return (
    <div className="space-y-4">
      <Card title={`Daily air quality in ${selectedLocation?.name ?? '—'}`} subtitle="Change city with the location picker at the top"
        action={<Segmented label="Period" value={days} onChange={setDays} options={[{ value: 7, label: '7 days' }, { value: 30, label: '30 days' }, { value: 90, label: '90 days' }]} />}>
        <div className="mb-4 max-w-xs">
          <SelectField label="AQI category" name="daycat" value={category} onChange={setCategory}
            options={[{ value: '' as const, label: 'All days' }, ...AQI_ORDER.map((k) => ({ value: k, label: AQI_CATEGORIES[k].label }))] as { value: AqiCategory | ''; label: string }[]} />
        </div>
        {data.loading ? <Skeleton className="h-64" /> : data.error ? <ErrorState error={data.error} onRetry={data.reload} compact />
          : rows.length === 0 ? <EmptyState title="No days match" /> : (
            <div className="max-h-[28rem] overflow-auto">
              <table className="w-full min-w-[520px] text-left text-sm">
                <caption className="sr-only">Daily air quality</caption>
                <thead className="sticky top-0 bg-surface text-xs text-fg-muted">
                  <tr>
                    <th scope="col" className="py-2 font-medium">Date</th>
                    <th scope="col" className="py-2 text-right font-medium">Average AQI</th>
                    <th scope="col" className="py-2 text-right font-medium">Peak AQI</th>
                    <th scope="col" className="py-2 text-right font-medium">Avg PM2.5 (µg/m³)</th>
                    <th scope="col" className="py-2 pl-4 font-medium">Category</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {rows.map((d) => (
                    <tr key={d.day}>
                      <td className="py-2">{formatDate(`${d.day}T12:00:00`)}</td>
                      <td className="py-2 text-right tabular-nums">{formatNumber(d.avgAqi)}</td>
                      <td className="py-2 text-right tabular-nums">{formatNumber(d.maxAqi)}</td>
                      <td className="py-2 text-right tabular-nums">{formatNumber(d.avgPm25, 1)}</td>
                      <td className="py-2 pl-4">{d.category && <Badge color={AQI_CATEGORIES[d.category].color} textColor={AQI_CATEGORIES[d.category].text}>{AQI_CATEGORIES[d.category].label}</Badge>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
      </Card>
      <Card title="30-day AQI trend">
        {trend.loading ? <Skeleton className="h-64" /> : trend.error ? <ErrorState error={trend.error} onRetry={trend.reload} compact />
          : <AqiTrendChart points={trend.data!.points} range="30d" timeZone={selectedLocation?.timezone} />}
      </Card>
    </div>
  );
}

export function HistoryPage() {
  const [tab, setTab] = useState<Tab>('estimates');
  return (
    <div className="space-y-6">
      <PageHeader title="History" description="Your past risk estimates and the recorded air quality."
        actions={<Segmented label="View" value={tab} onChange={setTab} options={[{ value: 'estimates', label: 'Risk estimates' }, { value: 'air', label: 'Daily air quality' }]} />} />
      {tab === 'estimates' ? <EstimatesHistory /> : <AirHistory />}
    </div>
  );
}
