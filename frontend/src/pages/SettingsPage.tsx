import { CheckCircle2, Trash2 } from 'lucide-react';
import { FormEvent, useEffect, useState } from 'react';
import { Button, Card, PageHeader } from '../components/ui';
import { CheckRow, ChoiceGroup, SelectField } from '../components/ui/Form';
import { useApp } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import { ApiError, errorMessage } from '../services/api';
import { authApi } from '../services/endpoints';
import type { DataSource, ThemePreference } from '../types/api';

export function SettingsPage() {
  const { settings, locations, updateSettings, setTheme, theme } = useApp();
  const { user, logout } = useAuth();

  const [home, setHome] = useState<number | ''>(settings?.defaultLocationId ?? '');
  const [mode, setMode] = useState<DataSource>(settings?.dataMode ?? 'demo');
  const [alertsEnabled, setAlertsEnabled] = useState(settings?.alertsEnabled ?? true);
  const [threshold, setThreshold] = useState(String(settings?.aqiAlertThreshold ?? 200));
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (!settings) return;
    setHome(settings.defaultLocationId ?? '');
    setMode(settings.dataMode);
    setAlertsEnabled(settings.alertsEnabled);
    setThreshold(String(settings.aqiAlertThreshold));
  }, [settings]);

  async function save(e: FormEvent) {
    e.preventDefault();
    const value = Number(threshold);
    if (!Number.isInteger(value) || value < 50 || value > 500) {
      setMessage({ ok: false, text: 'Alert threshold must be a whole number between 50 and 500.' });
      return;
    }
    setSaving(true);
    setMessage(null);
    try {
      await updateSettings({ defaultLocationId: home === '' ? null : home, dataMode: mode, alertsEnabled, aqiAlertThreshold: value });
      setMessage({ ok: true, text: 'Settings saved.' });
    } catch (err) {
      setMessage({ ok: false, text: errorMessage(err) });
    } finally {
      setSaving(false);
    }
  }

  // ----- Delete account -----
  const [confirming, setConfirming] = useState(false);
  const [password, setPassword] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  async function deleteAccount(e: FormEvent) {
    e.preventDefault();
    setDeleting(true);
    setDeleteError(null);
    try {
      await authApi.deleteAccount(password);
      logout();
    } catch (err) {
      setDeleteError(err instanceof ApiError && err.code === 'INVALID_CREDENTIALS' ? 'Password is incorrect.' : errorMessage(err));
      setDeleting(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader title="Settings" description={`Signed in as ${user?.email}`} />

      <form onSubmit={save} className="space-y-6" noValidate>
        <Card title="Data and location">
          <div className="space-y-5">
            <ChoiceGroup label="Data source" value={mode} onChange={setMode}
              hint="Live: Open-Meteo atmospheric-model data, updated hourly. Demo: simulated values for demonstrations and offline use."
              options={[{ value: 'live', label: 'Live data' }, { value: 'demo', label: 'Demo data' }]} />
            <div className="max-w-sm">
              <SelectField label="Home location" name="home" value={home} onChange={setHome}
                hint="Air-quality alerts are sent for this location."
                options={[{ value: '' as const, label: 'None' }, ...locations.map((l) => ({ value: l.id, label: `${l.name}${l.state ? `, ${l.state}` : ''}` }))] as { value: number | ''; label: string }[]} />
            </div>
          </div>
        </Card>

        <Card title="Alerts">
          <div className="space-y-4">
            <CheckRow label="Enable alerts" description="AQI thresholds, PM2.5 spikes, rapid deterioration and high risk estimates"
              checked={alertsEnabled} onChange={setAlertsEnabled} />
            <div className="max-w-xs">
              <label htmlFor="threshold" className="label">Personal AQI alert level</label>
              <input id="threshold" inputMode="numeric" className="input" value={threshold} onChange={(e) => setThreshold(e.target.value)} disabled={!alertsEnabled} />
              <p className="mt-1 text-xs text-fg-muted">You always get alerts above 100 and 200. Set another level (50–500) for an extra alert, e.g. 150.</p>
            </div>
          </div>
        </Card>

        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" loading={saving}>Save settings</Button>
          {message && (
            <span role={message.ok ? 'status' : 'alert'} className={message.ok ? 'inline-flex items-center gap-1.5 text-sm text-success' : 'text-sm text-danger'}>
              {message.ok && <CheckCircle2 className="h-4 w-4" aria-hidden />}{message.text}
            </span>
          )}
        </div>
      </form>

      <Card title="Appearance">
        <ChoiceGroup<ThemePreference> label="Theme" value={theme} onChange={setTheme}
          options={[{ value: 'system', label: 'System' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]} />
      </Card>

      {!user?.isDemo && <Card title="Delete account" subtitle="Permanently deletes your account, health profile, risk estimates, settings and alerts. This cannot be undone.">
        {!confirming ? (
          <Button variant="danger" onClick={() => setConfirming(true)} icon={<Trash2 className="h-4 w-4" />}>Delete my account and data</Button>
        ) : (
          <form onSubmit={deleteAccount} className="max-w-sm space-y-3">
            <div>
              <label htmlFor="confirm-password" className="label">Enter your password to confirm</label>
              <input id="confirm-password" type="password" autoComplete="current-password" className="input" value={password}
                onChange={(e) => setPassword(e.target.value)} />
            </div>
            {deleteError && <p role="alert" className="text-sm text-danger">{deleteError}</p>}
            <div className="flex gap-2">
              <Button type="submit" variant="danger" loading={deleting} disabled={!password}>Permanently delete</Button>
              <Button type="button" variant="secondary" onClick={() => { setConfirming(false); setPassword(''); setDeleteError(null); }}>Cancel</Button>
            </div>
          </form>
        )}
      </Card>}
    </div>
  );
}
