import { CheckCircle2, Lock } from 'lucide-react';
import { FormEvent, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, Card, ErrorState, PageHeader, Skeleton } from '../components/ui';
import { CheckRow, ChoiceGroup, SelectField } from '../components/ui/Form';
import { useAuth } from '../context/AuthContext';
import { useApi } from '../hooks/useApi';
import { ApiError, errorMessage } from '../services/api';
import { healthApi } from '../services/endpoints';
import type { HealthProfile } from '../types/api';
import { formatDateTime } from '../utils/format';

type ProfileForm = Omit<HealthProfile, 'updatedAt' | 'age' | 'outdoorHoursPerDay'> & { age: string; outdoorHoursPerDay: string };

const EMPTY: ProfileForm = {
  age: '', gender: 'prefer_not_to_say', smokingStatus: 'never', activityLevel: 'moderate', occupationExposure: 'indoor',
  outdoorHoursPerDay: '2', hasAsthma: false, hasCopd: false, hasAllergies: false, priorRespiratoryIssues: false,
};

const toForm = (p: HealthProfile): ProfileForm => ({ ...p, age: String(p.age), outdoorHoursPerDay: String(p.outdoorHoursPerDay) });

/** Client-side checks mirror the server rules, so users see errors before submitting. */
function validate(form: ProfileForm): Record<string, string> {
  const errors: Record<string, string> = {};
  const age = Number(form.age);
  if (!form.age.trim() || !Number.isInteger(age) || age < 10 || age > 100) errors.age = 'Enter a whole number between 10 and 100';
  const hours = Number(form.outdoorHoursPerDay);
  if (!form.outdoorHoursPerDay.trim() || Number.isNaN(hours) || hours < 0 || hours > 24) errors.outdoorHoursPerDay = 'Enter hours between 0 and 24';
  return errors;
}

export function ProfilePage() {
  const { user } = useAuth();
  const readOnly = Boolean(user?.isDemo);
  const profile = useApi((s) => healthApi.getProfile(s), []);
  const [form, setForm] = useState<ProfileForm>(EMPTY);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    if (profile.data) setForm(toForm(profile.data));
  }, [profile.data]);

  const set = <K extends keyof ProfileForm>(key: K, value: ProfileForm[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    setSaved(null);
  };

  async function submit(e: FormEvent) {
    e.preventDefault();
    const clientErrors = validate(form);
    setErrors(clientErrors);
    setSubmitError(null);
    if (Object.keys(clientErrors).length) return;
    setSaving(true);
    try {
      const result = await healthApi.saveProfile({ ...form, age: Number(form.age), outdoorHoursPerDay: Number(form.outdoorHoursPerDay) });
      setSaved(result.updatedAt ?? new Date().toISOString());
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fieldErrors).length) setErrors(err.fieldErrors);
      else setSubmitError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  if (profile.loading) return <Skeleton className="h-96" />;
  if (profile.error) return <ErrorState error={profile.error} onRetry={profile.reload} />;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader
        title="Health profile"
        description="Stable information used for your respiratory risk estimates. Current symptoms are entered on the Health Risk page."
      />

      <p className="flex items-start gap-2 rounded-lg border border-border bg-surface-2 p-3 text-xs text-fg-muted">
        <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
        Only you can see this information. We store your age (not your date of birth) and only the details the model uses.
        You can delete your account and all data in Settings.
      </p>

      {readOnly && (
        <p role="status" className="rounded-lg border border-primary/30 bg-primary/10 p-3 text-sm text-primary">
          This is the shared demo profile, so it cannot be changed. Create your own account to enter your details.
        </p>
      )}
      <form onSubmit={submit} noValidate className="space-y-6">
        <fieldset disabled={readOnly} className="space-y-6 disabled:opacity-70">
        <Card title="About you">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="age" className="label">Age (years)</label>
              <input id="age" inputMode="numeric" className="input" value={form.age} onChange={(e) => set('age', e.target.value)}
                aria-invalid={Boolean(errors.age)} aria-describedby={errors.age ? 'age-error' : undefined} />
              {errors.age && <p id="age-error" className="mt-1 text-xs text-danger">{errors.age}</p>}
            </div>
            <SelectField label="Gender" name="gender" value={form.gender} onChange={(v) => set('gender', v)} options={[
              { value: 'female', label: 'Female' }, { value: 'male', label: 'Male' },
              { value: 'other', label: 'Other' }, { value: 'prefer_not_to_say', label: 'Prefer not to say' },
            ]} />
          </div>
        </Card>

        <Card title="Lifestyle and exposure">
          <div className="space-y-5">
            <ChoiceGroup label="Smoking status" value={form.smokingStatus} onChange={(v) => set('smokingStatus', v)} options={[
              { value: 'never', label: 'Never' }, { value: 'former', label: 'Former' }, { value: 'current', label: 'Current' },
            ]} />
            <ChoiceGroup label="Physical activity level" value={form.activityLevel} onChange={(v) => set('activityLevel', v)} options={[
              { value: 'sedentary', label: 'Sedentary' }, { value: 'light', label: 'Light' },
              { value: 'moderate', label: 'Moderate' }, { value: 'active', label: 'Active' },
            ]} />
            <ChoiceGroup label="Work / daily environment" value={form.occupationExposure} onChange={(v) => set('occupationExposure', v)}
              hint="Industrial: factories, construction, mining, workshops." options={[
                { value: 'indoor', label: 'Mostly indoor' }, { value: 'mixed', label: 'Mixed' },
                { value: 'outdoor', label: 'Mostly outdoor' }, { value: 'industrial', label: 'Industrial' },
              ]} />
            <div className="max-w-xs">
              <label htmlFor="outdoor" className="label">Time outdoors on a typical day (hours)</label>
              <input id="outdoor" inputMode="decimal" className="input" value={form.outdoorHoursPerDay}
                onChange={(e) => set('outdoorHoursPerDay', e.target.value)} aria-invalid={Boolean(errors.outdoorHoursPerDay)} />
              {errors.outdoorHoursPerDay && <p className="mt-1 text-xs text-danger">{errors.outdoorHoursPerDay}</p>}
            </div>
          </div>
        </Card>

        <Card title="Respiratory history" subtitle="Has a healthcare professional ever told you that you have…">
          <div className="grid gap-3 sm:grid-cols-2">
            <CheckRow label="Asthma" checked={form.hasAsthma} onChange={(v) => set('hasAsthma', v)} />
            <CheckRow label="COPD" description="Chronic obstructive pulmonary disease, e.g. chronic bronchitis or emphysema"
              checked={form.hasCopd} onChange={(v) => set('hasCopd', v)} />
            <CheckRow label="Allergies affecting breathing" description="e.g. allergic rhinitis, dust or pollen allergy"
              checked={form.hasAllergies} onChange={(v) => set('hasAllergies', v)} />
            <CheckRow label="Other previous respiratory problems" description="e.g. pneumonia, tuberculosis, frequent bronchitis"
              checked={form.priorRespiratoryIssues} onChange={(v) => set('priorRespiratoryIssues', v)} />
          </div>
        </Card>

        </fieldset>
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" loading={saving} disabled={readOnly}>Save profile</Button>
          {saved && (
            <span className="inline-flex items-center gap-1.5 text-sm text-success" role="status">
              <CheckCircle2 className="h-4 w-4" aria-hidden /> Saved {formatDateTime(saved)} ·{' '}
              <Link to="/health-risk" className="font-medium underline">Run a risk estimate</Link>
            </span>
          )}
          {submitError && <span role="alert" className="text-sm text-danger">{submitError}</span>}
          {!saved && profile.data?.updatedAt && <span className="text-xs text-fg-muted">Last updated {formatDateTime(profile.data.updatedAt)}</span>}
        </div>
      </form>
    </div>
  );
}
