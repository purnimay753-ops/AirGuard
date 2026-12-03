import { Activity, AlertOctagon, HeartPulse, ShieldCheck, Wind } from 'lucide-react';
import type { Prediction, Recommendation, RiskCategory } from '../../types/api';
import { RISK_CATEGORIES, RISK_ORDER } from '../../utils/aqi';
import { cx } from '../ui';

/** Horizontal 0–100 bar with the four risk bands and a marker at the score. */
export function RiskBar({ score, category }: { score: number; category: RiskCategory }) {
  const widths: Record<RiskCategory, number> = { low: 30, moderate: 30, high: 20, very_high: 20 };
  return (
    <div>
      <div className="relative">
        <div className="flex h-2.5 overflow-hidden rounded-full" aria-hidden>
          {RISK_ORDER.map((key) => (
            <div key={key} style={{ width: `${widths[key]}%`, backgroundColor: RISK_CATEGORIES[key].color, opacity: key === category ? 1 : 0.35 }} />
          ))}
        </div>
        <div
          className="absolute -top-1 h-4.5 w-1 -translate-x-1/2 rounded-full bg-fg shadow"
          style={{ left: `${Math.min(100, Math.max(0, score))}%`, height: '18px' }}
          aria-hidden
        />
      </div>
      <div className="mt-1.5 flex justify-between text-[10px] text-fg-muted" aria-hidden>
        <span>0</span><span>30</span><span>60</span><span>80</span><span>100</span>
      </div>
    </div>
  );
}

const CATEGORY_ICONS: Record<Recommendation['category'], typeof Activity> = {
  activity: Activity,
  protection: ShieldCheck,
  health: HeartPulse,
  monitoring: Wind,
};

export function RecommendationList({ prediction, limit }: { prediction: Prediction; limit?: number }) {
  const { items, seekCareNotice } = prediction.recommendations;
  const shown = limit ? items.slice(0, limit) : items;
  return (
    <div className="space-y-3">
      {seekCareNotice && (
        <p role="alert" className="flex gap-2 rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">
          <AlertOctagon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          {seekCareNotice}
        </p>
      )}
      <ul className="space-y-2">
        {shown.map((item) => {
          const Icon = CATEGORY_ICONS[item.category];
          return (
            <li key={item.id} className="flex gap-3 text-sm">
              <span className={cx('mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary')}>
                <Icon className="h-3.5 w-3.5" aria-hidden />
              </span>
              <span className="text-fg">{item.text}</span>
            </li>
          );
        })}
      </ul>
      {limit && items.length > limit && <p className="text-xs text-fg-muted">+{items.length - limit} more on the Health Risk page</p>}
    </div>
  );
}
