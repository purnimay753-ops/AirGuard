import { FlaskConical, Radio } from 'lucide-react';
import { useState } from 'react';
import { useApp } from '../../context/AppContext';
import type { DataSource } from '../../types/api';
import { cx } from '../ui';

/** LIVE DATA / DEMO DATA switch. The choice is saved in the user's settings. */
export function ModeToggle() {
  const { dataMode, setDataMode } = useApp();
  const [saving, setSaving] = useState(false);

  async function choose(mode: DataSource) {
    if (mode === dataMode || saving) return;
    setSaving(true);
    try {
      await setDataMode(mode);
    } finally {
      setSaving(false);
    }
  }

  const option = (mode: DataSource, label: string, Icon: typeof Radio, activeClass: string) => (
    <button
      role="radio"
      aria-checked={dataMode === mode}
      onClick={() => choose(mode)}
      disabled={saving}
      title={mode === 'live' ? 'Real data from Open-Meteo (updated hourly)' : 'Simulated data for demonstration'}
      className={cx(
        'inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold tracking-wide transition-colors',
        dataMode === mode ? activeClass : 'text-fg-muted hover:text-fg',
      )}
    >
      <Icon className="h-3.5 w-3.5" aria-hidden />
      {label}
    </button>
  );

  return (
    <div role="radiogroup" aria-label="Data source" className="inline-flex rounded-lg border border-border bg-surface-2 p-0.5">
      {option('live', 'LIVE', Radio, 'bg-success/15 text-success')}
      {option('demo', 'DEMO', FlaskConical, 'bg-warning/15 text-warning')}
    </div>
  );
}
