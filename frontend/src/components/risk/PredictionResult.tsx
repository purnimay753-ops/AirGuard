import { ArrowDownRight, ArrowUpRight, Info } from 'lucide-react';
import type { Prediction } from '../../types/api';
import { AQI_CATEGORIES, RISK_CATEGORIES, RISK_ORDER } from '../../utils/aqi';
import { formatDateTime, formatNumber } from '../../utils/format';
import { Badge, Card, Disclaimer } from '../ui';
import { RiskGauge } from './RiskGauge';
import { RecommendationList } from './RiskWidgets';

const COUGH = ['None', 'Occasional', 'Frequent', 'Persistent'];

/** Full display of one risk estimate: gauge, probabilities, factors, inputs, recommendations. */
export function PredictionResult({ prediction }: { prediction: Prediction }) {
  const { explanation, environment: env, symptoms } = prediction;
  const maxShare = Math.max(1, ...explanation.factors.map((f) => f.sharePercent));

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-5">
        <Card className="lg:col-span-2" title="Estimated respiratory risk"
          subtitle={`${prediction.location?.name ?? '—'} · ${formatDateTime(prediction.createdAt)}`}>
          <RiskGauge score={prediction.riskScore} category={prediction.riskCategory} />
          <div className="mt-5 space-y-1.5" aria-label="Class probabilities">
            <p className="text-xs font-medium text-fg-muted">Model probability for each category</p>
            {RISK_ORDER.map((key) => {
              const p = prediction.probabilities[key] ?? 0;
              return (
                <div key={key} className="flex items-center gap-2 text-xs">
                  <span className="w-16 text-fg-muted">{RISK_CATEGORIES[key].label}</span>
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-surface-2">
                    <div className="h-full rounded-full" style={{ width: `${p * 100}%`, backgroundColor: RISK_CATEGORIES[key].color }} />
                  </div>
                  <span className="w-11 text-right tabular-nums">{(p * 100).toFixed(p < 0.01 && p > 0 ? 1 : 0)}%</span>
                </div>
              );
            })}
          </div>
          <p className="mt-4 text-xs text-fg-muted">
            A typical person in typical air scores about <strong className="text-fg">{Math.round(explanation.referenceScore)}</strong>.
            {' '}Data: {prediction.dataSource === 'demo' ? <Badge className="bg-warning/15 text-warning">DEMO</Badge> : <Badge className="bg-success/15 text-success">LIVE</Badge>}
          </p>
        </Card>

        <Card className="lg:col-span-3" title="Main contributing factors" subtitle="These factors contributed to the model's risk estimate.">
          {explanation.factors.length === 0 ? (
            <p className="text-sm text-fg-muted">Your inputs are close to the typical reference profile, so no single factor stands out.</p>
          ) : (
            <ul className="space-y-3">
              {explanation.factors.map((f) => {
                const up = f.direction === 'increased';
                return (
                  <li key={f.key}>
                    <div className="flex items-center justify-between gap-3 text-sm">
                      <span className="flex items-center gap-1.5 font-medium">
                        {up ? <ArrowUpRight className="h-4 w-4 text-danger" aria-label="increased" />
                          : <ArrowDownRight className="h-4 w-4 text-success" aria-label="decreased" />}
                        {f.label}
                      </span>
                      <span className="text-xs tabular-nums text-fg-muted">{f.sharePercent}%</span>
                    </div>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-2">
                      <div className={up ? 'h-full bg-danger/70' : 'h-full bg-success/70'} style={{ width: `${(f.sharePercent / maxShare) * 100}%` }} />
                    </div>
                    <p className="mt-1 text-xs text-fg-muted">
                      Yours: <span className="text-fg">{f.value}</span> · reference: {f.referenceValue}
                      {Math.abs(f.scoreChange) >= 0.5 && <> · score {f.scoreChange > 0 ? '+' : ''}{f.scoreChange}</>}
                    </p>
                  </li>
                );
              })}
            </ul>
          )}
          <p className="mt-4 flex gap-1.5 text-xs text-fg-muted">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
            {explanation.note}
          </p>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-5">
        <Card className="lg:col-span-3" title="Recommendations" subtitle={prediction.recommendations.headline}>
          <RecommendationList prediction={prediction} />
          <Disclaimer className="mt-4" />
        </Card>

        <Card className="lg:col-span-2" title="Inputs used for this estimate">
          <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
            <dt className="text-fg-muted">AQI</dt>
            <dd>
              {formatNumber(env.aqi)}{' '}
              {env.aqiCategory && <Badge color={AQI_CATEGORIES[env.aqiCategory].color} textColor={AQI_CATEGORIES[env.aqiCategory].text}>{env.aqiCategoryLabel}</Badge>}
            </dd>
            <dt className="text-fg-muted">PM2.5 / PM10</dt><dd>{formatNumber(env.pm25)} / {formatNumber(env.pm10)} µg/m³</dd>
            <dt className="text-fg-muted">NO₂ / O₃</dt><dd>{formatNumber(env.no2)} / {formatNumber(env.o3)} µg/m³</dd>
            <dt className="text-fg-muted">CO</dt><dd>{formatNumber(env.co, 2)} mg/m³</dd>
            <dt className="text-fg-muted">Weather</dt><dd>{formatNumber(env.temperatureC, 1)} °C · {formatNumber(env.humidityPct)}% · {formatNumber(env.windSpeedMs, 1)} m/s</dd>
            <dt className="text-fg-muted">Cough</dt><dd>{COUGH[symptoms.coughFrequency]}</dd>
            <dt className="text-fg-muted">Other symptoms</dt>
            <dd>{[
              symptoms.shortnessOfBreath && 'breathlessness', symptoms.wheezing && 'wheezing',
              symptoms.chestDiscomfort && 'chest discomfort', symptoms.recentSymptoms && 'recent symptoms',
            ].filter(Boolean).join(', ') || 'none'}</dd>
          </dl>
          <p className="mt-3 text-xs text-fg-muted">{env.averaging}</p>
          <p className="mt-2 text-xs text-fg-muted">Model {prediction.modelVersion}</p>
        </Card>
      </div>
    </div>
  );
}
