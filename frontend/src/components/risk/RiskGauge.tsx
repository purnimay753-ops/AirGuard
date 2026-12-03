import type { RiskCategory } from '../../types/api';
import { RISK_CATEGORIES } from '../../utils/aqi';

const BANDS: [number, number, RiskCategory][] = [[0, 30, 'low'], [30, 60, 'moderate'], [60, 80, 'high'], [80, 100, 'very_high']];
const CX = 120;
const CY = 120;
const R = 96;

/** Point on the semicircle for a value 0–100 (0 = left, 100 = right). */
function point(value: number, radius = R) {
  const angle = Math.PI * (1 - value / 100);
  return { x: CX + radius * Math.cos(angle), y: CY - radius * Math.sin(angle) };
}

function arc(from: number, to: number) {
  const a = point(from);
  const b = point(to);
  return `M ${a.x} ${a.y} A ${R} ${R} 0 0 1 ${b.x} ${b.y}`;
}

/** Semicircular risk meter with coloured bands and a needle at the score. */
export function RiskGauge({ score, category }: { score: number; category: RiskCategory }) {
  const clamped = Math.min(100, Math.max(0, score));
  const tip = point(clamped, R - 22);
  const style = RISK_CATEGORIES[category];

  return (
    <figure className="mx-auto w-full max-w-[280px]" aria-label={`Risk score ${Math.round(score)} out of 100, ${style.label} risk`}>
      <svg viewBox="-14 0 268 140" className="w-full" role="img" aria-hidden>
        {BANDS.map(([from, to, key]) => (
          <path key={key} d={arc(from + 0.6, to - 0.6)} fill="none" stroke={RISK_CATEGORIES[key].color}
            strokeWidth={18} strokeOpacity={key === category ? 1 : 0.3} />
        ))}
        {[0, 30, 60, 80, 100].map((v) => {
          const p = point(v, R + 18);
          return <text key={v} x={p.x} y={p.y + 4} textAnchor="middle" className="fill-fg-muted text-[9px]">{v}</text>;
        })}
        <line x1={CX} y1={CY} x2={tip.x} y2={tip.y} stroke="currentColor" strokeWidth={3} strokeLinecap="round" className="text-fg" />
        <circle cx={CX} cy={CY} r={6} className="fill-fg" />
      </svg>
      <figcaption className="-mt-4 text-center">
        <span className="text-4xl font-bold" style={{ color: style.color }}>{Math.round(score)}</span>
        <span className="text-sm text-fg-muted"> / 100</span>
        <span className="mt-1 block text-sm font-semibold" style={{ color: style.color }}>{style.label} estimated risk</span>
      </figcaption>
    </figure>
  );
}
