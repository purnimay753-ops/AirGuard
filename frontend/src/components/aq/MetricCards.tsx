import { Droplets, Gauge, Thermometer, Wind } from 'lucide-react';
import type { ReactNode } from 'react';
import type { Pollutants, Weather } from '../../types/api';
import { POLLUTANTS } from '../../utils/aqi';
import { formatNumber } from '../../utils/format';

function Metric({ label, value, unit, hint, icon, accent }: {
  label: string; value: string; unit: string; hint?: string; icon?: ReactNode; accent?: string;
}) {
  return (
    <div className="card animate-fade-in p-3.5">
      <div className="flex items-center justify-between text-xs font-medium text-fg-muted">
        <span className="flex items-center gap-1.5">
          {accent && <span className="h-2 w-2 rounded-full" style={{ backgroundColor: accent }} aria-hidden />}
          {label}
        </span>
        {icon}
      </div>
      <p className="mt-2 text-xl font-semibold text-fg">
        {value} <span className="text-xs font-normal text-fg-muted">{unit}</span>
      </p>
      {hint && <p className="mt-0.5 text-[11px] text-fg-muted">{hint}</p>}
    </div>
  );
}

/** Six pollutant concentration cards (latest hourly/10-min value). */
export function PollutantCards({ pollutants }: { pollutants: Pollutants }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
      {POLLUTANTS.map((p) => (
        <Metric
          key={p.key}
          label={p.label}
          accent={p.color}
          value={formatNumber(pollutants[p.key], p.key === 'co' ? 2 : 0)}
          unit={p.unit}
          hint={p.name}
        />
      ))}
    </div>
  );
}

export function WeatherCards({ weather }: { weather: Weather }) {
  const iconClass = 'h-4 w-4';
  return (
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      <Metric label="Temperature" value={formatNumber(weather.temperatureC, 1)} unit="°C" icon={<Thermometer className={iconClass} aria-hidden />} />
      <Metric label="Humidity" value={formatNumber(weather.humidityPct)} unit="%" icon={<Droplets className={iconClass} aria-hidden />} />
      <Metric label="Wind speed" value={formatNumber(weather.windSpeedMs, 1)} unit="m/s" icon={<Wind className={iconClass} aria-hidden />} />
      <Metric label="Pressure" value={formatNumber(weather.pressureHpa)} unit="hPa" hint="Surface pressure" icon={<Gauge className={iconClass} aria-hidden />} />
    </div>
  );
}
