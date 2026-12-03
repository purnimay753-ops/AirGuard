import { AlertOctagon, AlertTriangle, CheckCheck, Info, MapPin } from 'lucide-react';
import { useState } from 'react';
import { Button, Card, cx, EmptyState, ErrorState, PageHeader, Segmented, Skeleton } from '../components/ui';
import { useApi } from '../hooks/useApi';
import { useNow } from '../hooks/useNow';
import { errorMessage } from '../services/api';
import { alertsApi } from '../services/endpoints';
import type { Alert, AlertSeverity } from '../types/api';
import { formatDateTime, label, timeAgo } from '../utils/format';
import { notifyAlertsChanged } from '../utils/events';

const PAGE = 20;
const SEVERITY: Record<AlertSeverity, { icon: typeof Info; className: string; label: string }> = {
  info: { icon: Info, className: 'text-primary bg-primary/10', label: 'Info' },
  warning: { icon: AlertTriangle, className: 'text-warning bg-warning/10', label: 'Warning' },
  critical: { icon: AlertOctagon, className: 'text-danger bg-danger/10', label: 'Critical' },
};

export function AlertsPage() {
  const now = useNow();
  const [view, setView] = useState<'all' | 'unread'>('all');
  const [severity, setSeverity] = useState<AlertSeverity | 'any'>('any');
  const [limit, setLimit] = useState(PAGE);
  const [actionError, setActionError] = useState<string | null>(null);
  const list = useApi((s) => alertsApi.list({ unread: view === 'unread' || undefined, severity: severity === 'any' ? undefined : severity, limit }, s),
    [view, severity, limit]);
  const [busy, setBusy] = useState<string | null>(null);

  async function markRead(alert: Alert) {
    setBusy(alert.id);
    setActionError(null);
    try {
      await alertsApi.markRead(alert.id);
      list.reload();
      notifyAlertsChanged();
    } catch (err) {
      setActionError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  async function markAll() {
    setBusy('all');
    setActionError(null);
    try {
      await alertsApi.markAllRead();
      list.reload();
      notifyAlertsChanged();
    } catch (err) {
      setActionError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  const unread = list.data?.unread ?? 0;

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <PageHeader title="Alerts" description="Air-quality alerts for your home location and high risk-estimate alerts. Thresholds can be changed in Settings."
        actions={<Button variant="secondary" onClick={markAll} loading={busy === 'all'} disabled={unread === 0} icon={<CheckCheck className="h-4 w-4" />}>
          Mark all read{unread > 0 ? ` (${unread})` : ''}
        </Button>} />

      <div className="flex flex-wrap gap-3">
        <Segmented label="Read status" value={view} onChange={(v) => { setView(v); setLimit(PAGE); }}
          options={[{ value: 'all', label: 'All' }, { value: 'unread', label: `Unread${unread ? ` (${unread})` : ''}` }]} />
        <Segmented label="Severity" value={severity} onChange={(v) => { setSeverity(v); setLimit(PAGE); }}
          options={[{ value: 'any', label: 'Any severity' }, { value: 'critical', label: 'Critical' }, { value: 'warning', label: 'Warning' }, { value: 'info', label: 'Info' }]} />
      </div>
      {actionError && <p role="alert" className="text-sm text-danger">{actionError}</p>}

      {list.loading ? <Skeleton className="h-64" /> : list.error ? <Card><ErrorState error={list.error} onRetry={list.reload} /></Card>
        : list.data!.alerts.length === 0 ? (
          <Card><EmptyState title={view === 'unread' ? 'No unread alerts' : 'No alerts'}>
            Alerts are created when AQI at your home location crosses a threshold, PM2.5 spikes, air quality worsens quickly, or a risk estimate is high.
          </EmptyState></Card>
        ) : (
          <ul className="space-y-3">
            {list.data!.alerts.map((a) => {
              const s = SEVERITY[a.severity];
              const Icon = s.icon;
              return (
                <li key={a.id} className={cx('card flex gap-3 p-4', !a.isRead && 'border-l-4 border-l-primary')}>
                  <span className={cx('flex h-9 w-9 shrink-0 items-center justify-center rounded-lg', s.className)}>
                    <Icon className="h-4.5 w-4.5" aria-hidden />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <h2 className={cx('text-sm', a.isRead ? 'font-medium' : 'font-semibold')}>{a.title}</h2>
                      <span className={cx('rounded px-1.5 text-[10px] font-semibold uppercase', s.className)}>{s.label}</span>
                      {!a.isRead && <span className="rounded bg-primary px-1.5 text-[10px] font-semibold uppercase text-primary-fg">New</span>}
                    </div>
                    <p className="mt-1 text-sm text-fg-muted">{a.message}</p>
                    <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-fg-muted">
                      <time dateTime={a.createdAt} title={formatDateTime(a.createdAt)}>{timeAgo(a.createdAt, now)}</time>
                      {a.location?.name && <span className="inline-flex items-center gap-1"><MapPin className="h-3 w-3" aria-hidden />{a.location.name}</span>}
                      <span>{label(a.type)}</span>
                    </p>
                  </div>
                  {!a.isRead && (
                    <Button variant="ghost" className="self-start" onClick={() => markRead(a)} loading={busy === a.id}>Mark read</Button>
                  )}
                </li>
              );
            })}
          </ul>
        )}

      {list.data && list.data.total > list.data.alerts.length && (
        <div className="text-center">
          <Button variant="secondary" onClick={() => setLimit((l) => Math.min(100, l + PAGE))} disabled={limit >= 100}>Load more</Button>
        </div>
      )}
    </div>
  );
}
