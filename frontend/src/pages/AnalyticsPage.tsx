import { AlertTriangle, Database, FlaskConical } from 'lucide-react';
import { useState } from 'react';
import { Bar, BarChart, CartesianGrid, ErrorBar, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { DistributionChart } from '../components/charts/AirCharts';
import { Badge, Card, ErrorState, PageHeader, Segmented, Skeleton } from '../components/ui';
import { useApp } from '../context/AppContext';
import { useApi } from '../hooks/useApi';
import { airQualityApi, systemApi } from '../services/endpoints';
import type { ModelInfo } from '../types/api';
import { RISK_CATEGORIES } from '../utils/aqi';
import { formatDateTime, label } from '../utils/format';

const pct = (v: number) => `${(v * 100).toFixed(1)}%`;
const num = (v: number) => v.toFixed(3);

function HourlyPatternCard({ days }: { days: 7 | 30 | 90 }) {
  const { selectedLocation, dataMode } = useApp();
  const pattern = useApi((s) => airQualityApi.hourlyPattern(selectedLocation?.id, days, s), [selectedLocation?.id, dataMode, days]);
  return (
    <Card title="Typical PM2.5 by hour of day" subtitle={`Average over the last ${days} days (local time). Useful for planning outdoor activity.`}>
      {pattern.loading ? <Skeleton className="h-60" /> : pattern.error ? <ErrorState error={pattern.error} onRetry={pattern.reload} compact /> : (
        <ResponsiveContainer width="100%" height={240}>
          <BarChart data={pattern.data!.hours} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="hour" tickFormatter={(h) => `${h}:00`} interval={2} tickLine={false} />
            <YAxis tickLine={false} axisLine={false} width={44} />
            <Tooltip labelFormatter={(h) => `${h}:00–${h}:59`} formatter={(v: number) => [`${v} µg/m³`, 'Average PM2.5']} />
            <Bar dataKey="avgPm25" fill="#6366f1" radius={[3, 3, 0, 0]} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      )}
    </Card>
  );
}

function ConfusionMatrix({ info }: { info: ModelInfo }) {
  const matrix = info.final_test_metrics.confusion_matrix;
  const classes = info.classes;
  return (
    <div className="overflow-x-auto">
      <table className="mx-auto text-center text-xs">
        <caption className="mb-2 text-xs text-fg-muted">Rows: true class · Columns: predicted class · shading = share of the row</caption>
        <thead>
          <tr>
            <th />
            {classes.map((c) => <th key={c} scope="col" className="px-2 pb-1 font-medium text-fg-muted">{RISK_CATEGORIES[c].label}</th>)}
          </tr>
        </thead>
        <tbody>
          {matrix.map((row, i) => {
            const total = row.reduce((a, b) => a + b, 0) || 1;
            return (
              <tr key={classes[i]}>
                <th scope="row" className="pr-2 text-right font-medium text-fg-muted">{RISK_CATEGORIES[classes[i]].label}</th>
                {row.map((count, j) => {
                  const share = count / total;
                  return (
                    <td key={j} className="h-12 w-16 border border-border tabular-nums"
                      style={{ backgroundColor: `rgb(var(--primary) / ${0.08 + share * 0.8})`, color: share > 0.5 ? 'rgb(var(--primary-fg))' : undefined }}>
                      <div className="font-semibold">{count}</div>
                      <div className="opacity-80">{Math.round(share * 100)}%</div>
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function ModelCard() {
  const model = useApi((s) => systemApi.modelInfo(s), []);
  if (model.loading) return <Skeleton className="h-96" />;
  if (model.error) return <Card title="Model card"><ErrorState error={model.error} onRetry={model.reload} /></Card>;
  const info = model.data!;
  const final = info.final_test_metrics;
  const importance = info.permutation_importance.slice(0, 12).map((d) => ({ ...d, feature: label(d.feature), mean: Math.max(0, d.mean) }));

  return (
    <div className="space-y-4">
      {info.dataset.synthetic && (
        <div className="flex gap-3 rounded-xl border border-warning/40 bg-warning/10 p-4 text-sm text-fg">
          <FlaskConical className="mt-0.5 h-5 w-5 shrink-0 text-warning" aria-hidden />
          <p>
            <strong>Trained on synthetic data.</strong> No public dataset links individuals' respiratory outcomes to their personal pollution exposure,
            so the model was trained on <em>{info.dataset.name}</em> ({info.dataset.rows_used.toLocaleString('en-IN')} generated records with
            documented, assumption-based relationships). The metrics below show how well the pipeline recovers those patterns. They are not
            evidence of clinical accuracy.
          </p>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          ['Macro F1 (test)', num(final.f1_macro), 'Main metric: balances all four classes'],
          ['Balanced accuracy', pct(final.balanced_accuracy), 'Average recall per class'],
          ['ROC-AUC (one-vs-rest)', num(final.roc_auc_ovr_macro), 'Ranking quality, 0.5 = chance'],
          ['Off by 2+ categories', pct(final.off_by_two_or_more_rate), 'e.g. "low" predicted for "high"'],
        ].map(([label, value, hint]) => (
          <div key={label} className="card p-4">
            <p className="text-xs font-medium text-fg-muted">{label}</p>
            <p className="mt-1 text-2xl font-semibold">{value}</p>
            <p className="mt-0.5 text-xs text-fg-muted">{hint}</p>
          </div>
        ))}
      </div>

      <Card title="Model comparison" subtitle={`Selection rule: ${info.selection_rule}. Test-set figures are reported, never used for selection.`}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="border-b border-border text-xs text-fg-muted">
              <tr>
                <th scope="col" className="py-2 font-medium">Model</th>
                <th scope="col" className="py-2 text-right font-medium">CV macro F1</th>
                <th scope="col" className="py-2 text-right font-medium">Test macro F1</th>
                <th scope="col" className="py-2 text-right font-medium">Accuracy</th>
                <th scope="col" className="py-2 text-right font-medium">Balanced acc.</th>
                <th scope="col" className="py-2 text-right font-medium">ROC-AUC</th>
                <th scope="col" className="py-2 text-right font-medium">Recall (very high)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {info.comparison.map((c) => (
                <tr key={c.name} className={c.selected ? 'bg-primary/5' : undefined}>
                  <td className="py-2 font-medium">{c.display_name} {c.selected && <Badge className="ml-1 bg-primary/15 text-primary">Selected</Badge>}</td>
                  <td className="py-2 text-right tabular-nums">{num(c.cv_f1_macro.mean)} ± {num(c.cv_f1_macro.std)}</td>
                  <td className="py-2 text-right tabular-nums">{num(c.test.f1_macro)}</td>
                  <td className="py-2 text-right tabular-nums">{pct(c.test.accuracy)}</td>
                  <td className="py-2 text-right tabular-nums">{pct(c.test.balanced_accuracy)}</td>
                  <td className="py-2 text-right tabular-nums">{num(c.test.roc_auc_ovr_macro)}</td>
                  <td className="py-2 text-right tabular-nums">{pct(c.test_recall_very_high)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs text-fg-muted">
          Final model: {info.algorithm} · calibration: {info.calibration} · decision rule: {info.decision_rule.replace('_', ' ')} (chosen on a validation split)
          · version {info.model_version} · trained {formatDateTime(info.trained_at)}
        </p>
        {info.serving && <p className="mt-1 text-xs text-fg-muted">Serving: {info.serving}</p>}
      </Card>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card title="Confusion matrix (test set)" subtitle="Most errors are between neighbouring categories">
          <ConfusionMatrix info={info} />
          <table className="mt-4 w-full text-xs">
            <thead className="text-fg-muted"><tr><th className="text-left font-medium">Class</th><th className="text-right font-medium">Precision</th><th className="text-right font-medium">Recall</th><th className="text-right font-medium">F1</th><th className="text-right font-medium">Support</th></tr></thead>
            <tbody>
              {info.classes.map((c) => {
                const m = final.per_class[c];
                return <tr key={c}><td>{RISK_CATEGORIES[c].label}</td><td className="text-right tabular-nums">{num(m.precision)}</td><td className="text-right tabular-nums">{num(m.recall)}</td><td className="text-right tabular-nums">{num(m['f1-score'])}</td><td className="text-right tabular-nums">{m.support}</td></tr>;
              })}
            </tbody>
          </table>
        </Card>

        <Card title="Which inputs matter most" subtitle="Permutation importance: drop in macro F1 when an input is shuffled (test set)">
          <ResponsiveContainer width="100%" height={340}>
            <BarChart data={importance} layout="vertical" margin={{ top: 0, right: 16, left: 8, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" horizontal={false} />
              <XAxis type="number" tickLine={false} axisLine={false} tickFormatter={(v) => v.toFixed(2)} />
              <YAxis type="category" dataKey="feature" width={150} tickLine={false} axisLine={false} interval={0} />
              <Tooltip formatter={(v: number) => [v.toFixed(4), 'Drop in macro F1']} />
              <Bar dataKey="mean" fill="#14a394" radius={[0, 3, 3, 0]} isAnimationActive={false}>
                <ErrorBar dataKey="std" width={3} strokeWidth={1} direction="x" />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </Card>
      </div>

      <Card title="Limitations">
        <ul className="space-y-2 text-sm">
          {info.limitations.map((l) => (
            <li key={l} className="flex gap-2"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden />{l}</li>
          ))}
          <li className="flex gap-2"><Database className="mt-0.5 h-4 w-4 shrink-0 text-fg-muted" aria-hidden />
            The pipeline can be retrained on a real research dataset by changing the dataset configuration. No code changes are needed.</li>
        </ul>
      </Card>
    </div>
  );
}

export function AnalyticsPage() {
  const { selectedLocation, dataMode } = useApp();
  const [days, setDays] = useState<7 | 30 | 90>(30);
  const distribution = useApi((s) => airQualityApi.distribution(selectedLocation?.id, days, s), [selectedLocation?.id, dataMode, days]);

  return (
    <div className="space-y-6">
      <PageHeader title="Analytics" description={`Air-quality patterns for ${selectedLocation?.name ?? '—'} and the model card for the risk estimator.`}
        actions={<Segmented label="Period" value={days} onChange={setDays} options={[{ value: 7, label: '7 days' }, { value: 30, label: '30 days' }, { value: 90, label: '90 days' }]} />} />

      <div className="grid gap-4 xl:grid-cols-2">
        <Card title="AQI distribution" subtitle={distribution.data?.basis}>
          {distribution.loading ? <Skeleton className="h-56" /> : distribution.error ? <ErrorState error={distribution.error} onRetry={distribution.reload} compact />
            : <DistributionChart distribution={distribution.data!} />}
        </Card>
        <HourlyPatternCard days={days} />
      </div>

      <section aria-labelledby="model-card" className="space-y-4">
        <h2 id="model-card" className="pt-2 text-lg font-semibold">Model card: respiratory risk estimator</h2>
        <ModelCard />
      </section>
    </div>
  );
}
