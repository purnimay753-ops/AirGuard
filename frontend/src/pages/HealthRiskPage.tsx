import { Play, UserRound } from 'lucide-react';
import { FormEvent, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { PredictionResult } from '../components/risk/PredictionResult';
import { Badge, Button, Card, EmptyState, ErrorState, PageHeader, Skeleton, Spinner } from '../components/ui';
import { CheckRow, ChoiceGroup } from '../components/ui/Form';
import { useApp } from '../context/AppContext';
import { useApi } from '../hooks/useApi';
import { errorMessage } from '../services/api';
import { healthApi, predictionsApi } from '../services/endpoints';
import type { Prediction, Symptoms } from '../types/api';
import { RISK_CATEGORIES } from '../utils/aqi';
import { formatDateTime } from '../utils/format';
import { notifyAlertsChanged } from '../utils/events';

const NO_SYMPTOMS: Symptoms = { coughFrequency: 0, shortnessOfBreath: false, wheezing: false, chestDiscomfort: false, recentSymptoms: false };

export function HealthRiskPage() {
  const { selectedLocation, dataMode } = useApp();
  const profile = useApi((s) => healthApi.getProfile(s), []);
  const latest = useApi((s) => predictionsApi.latest(s), []);
  const history = useApi((s) => predictionsApi.history({ limit: 10 }, s), []);

  const [symptoms, setSymptoms] = useState<Symptoms>(NO_SYMPTOMS);
  const [shown, setShown] = useState<Prediction | null>(null);
  const [running, setRunning] = useState(false);
  const [runError, setRunError] = useState<string | null>(null);
  const [loadingId, setLoadingId] = useState<string | null>(null);

  useEffect(() => {
    if (latest.data && !shown) setShown(latest.data);
  }, [latest.data, shown]);

  const set = <K extends keyof Symptoms>(key: K, value: Symptoms[K]) => setSymptoms((s) => ({ ...s, [key]: value }));

  async function run(e: FormEvent) {
    e.preventDefault();
    setRunning(true);
    setRunError(null);
    try {
      const result = await predictionsApi.create(symptoms, selectedLocation?.id);
      setShown(result);
      history.reload();
      notifyAlertsChanged();
    } catch (err) {
      setRunError(errorMessage(err));
    } finally {
      setRunning(false);
    }
  }

  async function open(id: string) {
    setLoadingId(id);
    try {
      setShown(await predictionsApi.byId(id));
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setRunError(errorMessage(err));
    } finally {
      setLoadingId(null);
    }
  }

  if (profile.loading) return <Spinner label="Loading your profile" />;
  if (profile.error) return <ErrorState error={profile.error} onRetry={profile.reload} />;

  return (
    <div className="space-y-6">
      <PageHeader title="Health risk" description="Model-estimated respiratory health risk from your profile, current symptoms and local air quality. Not a diagnosis." />

      {!profile.data ? (
        <Card>
          <EmptyState title="Complete your health profile first"
            action={
              <Link to="/profile" className="inline-flex items-center gap-2 rounded-lg bg-primary px-3.5 py-2 text-sm font-medium text-primary-fg hover:bg-primary/90">
                <UserRound className="h-4 w-4" aria-hidden /> Go to profile
              </Link>
            }>
            The estimate uses a few stable details (age, smoking status, respiratory history). It takes about a minute.
          </EmptyState>
        </Card>
      ) : (
        <Card title="New estimate" subtitle={
          <>Uses current conditions in <strong className="text-fg">{selectedLocation?.name}</strong> ({dataMode === 'demo' ? 'demo data' : 'live data'}) and your saved profile · <Link to="/profile" className="text-primary hover:underline">edit profile</Link></>
        }>
          <form onSubmit={run} className="space-y-4">
            <ChoiceGroup label="Coughing in the past few days" value={symptoms.coughFrequency} onChange={(v) => set('coughFrequency', v)} options={[
              { value: 0, label: 'None' }, { value: 1, label: 'Occasional' }, { value: 2, label: 'Frequent' }, { value: 3, label: 'Persistent' },
            ]} />
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <CheckRow label="Shortness of breath" checked={symptoms.shortnessOfBreath} onChange={(v) => set('shortnessOfBreath', v)} />
              <CheckRow label="Wheezing" checked={symptoms.wheezing} onChange={(v) => set('wheezing', v)} />
              <CheckRow label="Chest discomfort" checked={symptoms.chestDiscomfort} onChange={(v) => set('chestDiscomfort', v)} />
              <CheckRow label="Other recent respiratory symptoms" description="In the last 2 weeks" checked={symptoms.recentSymptoms} onChange={(v) => set('recentSymptoms', v)} />
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Button type="submit" loading={running} icon={<Play className="h-4 w-4" />}>Run risk estimate</Button>
              {runError && <p role="alert" className="text-sm text-danger">{runError}</p>}
            </div>
          </form>
        </Card>
      )}

      {latest.loading ? <Skeleton className="h-80" /> : shown ? <PredictionResult prediction={shown} /> : profile.data && (
        <Card><EmptyState title="No estimates yet">Choose your current symptoms above and run your first estimate.</EmptyState></Card>
      )}

      <Card title="Previous estimates" subtitle="Your 10 most recent. See History for filters and export.">
        {history.loading ? <Skeleton className="h-32" /> : history.error ? <ErrorState error={history.error} onRetry={history.reload} compact />
          : history.data!.predictions.length === 0 ? <p className="text-sm text-fg-muted">None yet.</p> : (
            <ul className="divide-y divide-border">
              {history.data!.predictions.map((p) => {
                const style = RISK_CATEGORIES[p.riskCategory];
                return (
                  <li key={p.id}>
                    <button onClick={() => open(p.id)} aria-current={shown?.id === p.id}
                      className="flex w-full flex-wrap items-center gap-x-4 gap-y-1 px-1 py-2.5 text-left text-sm hover:bg-surface-2 aria-[current=true]:bg-primary/5">
                      <span className="w-36 text-fg-muted">{formatDateTime(p.createdAt)}</span>
                      <span className="w-28">{p.location?.name}</span>
                      <span className="w-20 tabular-nums">AQI {p.aqi ?? '—'}</span>
                      <Badge color={style.color} textColor={style.text}>{style.label} · {Math.round(p.riskScore)}</Badge>
                      {p.dataSource === 'demo' && <Badge className="bg-warning/15 text-warning">DEMO</Badge>}
                      {loadingId === p.id && <span className="text-xs text-fg-muted">Loading…</span>}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
      </Card>
    </div>
  );
}
