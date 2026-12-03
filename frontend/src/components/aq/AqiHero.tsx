import { AlertTriangle, Clock, MapPin } from 'lucide-react';
import { useNow } from '../../hooks/useNow';
import type { CurrentAirQuality } from '../../types/api';
import { AQI_CATEGORIES, POLLUTANT_LABEL } from '../../utils/aqi';
import { formatTime, timeAgo } from '../../utils/format';
import { Badge, Card } from '../ui';

/** Headline card: location, AQI, category, CPCB health statement and data freshness. */
export function AqiHero({ data }: { data: CurrentAirQuality }) {
  const now = useNow();
  const { reading, category, freshness, location } = data;
  const style = AQI_CATEGORIES[category.key];

  return (
    <Card className="overflow-hidden p-0 sm:p-0">
      <div className="h-1.5" style={{ backgroundColor: style.color }} aria-hidden />
      <div className="flex flex-col gap-5 p-5 sm:flex-row sm:items-center">
        <div className="flex items-center gap-4">
          <div
            className="flex h-24 w-24 shrink-0 flex-col items-center justify-center rounded-2xl"
            style={{ backgroundColor: style.color, color: style.text }}
            aria-label={`AQI ${reading.aqi}, ${category.label}`}
          >
            <span className="text-3xl font-bold leading-none">{reading.aqi}</span>
            <span className="mt-1 text-[11px] font-semibold uppercase tracking-wide">AQI</span>
          </div>
          <div className="min-w-0">
            <p className="flex items-center gap-1 text-sm text-fg-muted">
              <MapPin className="h-3.5 w-3.5" aria-hidden />
              {location.name}{location.state ? `, ${location.state}` : ''}
            </p>
            <p className="mt-1 text-2xl font-semibold" style={{ color: style.color }}>{category.label}</p>
            <p className="text-sm text-fg-muted">
              CPCB range {category.range}
              {reading.dominantPollutant && <> · Main pollutant <strong className="text-fg">{POLLUTANT_LABEL[reading.dominantPollutant]}</strong></>}
            </p>
          </div>
        </div>

        <div className="flex-1 space-y-2 sm:border-l sm:border-border sm:pl-5">
          <p className="text-sm text-fg">{category.healthStatement}</p>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-fg-muted">
            <span className="inline-flex items-center gap-1">
              <Clock className="h-3.5 w-3.5" aria-hidden />
              Data for {formatTime(freshness.observedAt, location.timezone)}
            </span>
            <span>Last updated {timeAgo(freshness.fetchedAt, now)}</span>
            {data.source === 'demo' && <Badge className="bg-warning/15 text-warning">DEMO DATA</Badge>}
            {data.source === 'live' && <Badge className="bg-success/15 text-success">LIVE · hourly source</Badge>}
          </div>
          {freshness.stale && (
            <p className="flex items-start gap-1.5 rounded-md bg-warning/10 px-2 py-1.5 text-xs text-warning" role="status">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
              Showing the last available data. {freshness.providerError ?? 'The data source has not updated recently.'}
            </p>
          )}
        </div>
      </div>
    </Card>
  );
}
