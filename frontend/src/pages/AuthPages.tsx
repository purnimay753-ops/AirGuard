import { FormEvent, InputHTMLAttributes, ReactNode, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Button } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { ApiError, errorMessage } from '../services/api';

function AuthShell({ title, subtitle, children, footer }: { title: string; subtitle: string; children: ReactNode; footer: ReactNode }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-bg px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex items-center justify-center gap-2">
          <img src="/favicon.svg" alt="" className="h-9 w-9" />
          <span className="text-2xl font-semibold tracking-tight">AirGuard</span>
        </div>
        <div className="card p-6">
          <h1 className="text-xl font-semibold">{title}</h1>
          <p className="mb-5 mt-1 text-sm text-fg-muted">{subtitle}</p>
          {children}
        </div>
        <p className="mt-4 text-center text-sm text-fg-muted">{footer}</p>
        <p className="mt-6 text-center text-xs leading-relaxed text-fg-muted">
          Air-quality monitoring and model-estimated respiratory risk for educational purposes. Not a medical diagnosis.
        </p>
      </div>
    </div>
  );
}

function Field({ label, error, ...input }: InputHTMLAttributes<HTMLInputElement> & { label: string; error?: string }) {
  const id = input.id ?? input.name;
  return (
    <div>
      <label htmlFor={id} className="label">{label}</label>
      <input id={id} className="input" aria-invalid={Boolean(error)} aria-describedby={error ? `${id}-error` : undefined} {...input} />
      {error && <p id={`${id}-error`} className="mt-1 text-xs text-danger">{error}</p>}
    </div>
  );
}

function useAuthForm() {
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);

  async function run(action: () => Promise<void>) {
    setSubmitting(true);
    setError(null);
    setFieldErrors({});
    try {
      await action();
    } catch (err) {
      const fields = err instanceof ApiError ? err.fieldErrors : {};
      setFieldErrors(fields);
      if (Object.keys(fields).length === 0) setError(errorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }
  return { error, fieldErrors, submitting, run };
}

export function LoginPage() {
  const { user, login, loginDemo, sessionExpired } = useAuth();
  const demo = useAuthForm();
  const navigate = useNavigate();
  const from = (useLocation().state as { from?: string } | null)?.from ?? '/';
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const form = useAuthForm();

  if (user) return <Navigate to={from} replace />;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    form.run(async () => {
      await login(email, password);
      navigate(from, { replace: true });
    });
  };

  return (
    <AuthShell title="Log in" subtitle="Monitor air quality and your respiratory risk estimate."
      footer={<>No account? <Link to="/register" className="font-medium text-primary hover:underline">Create one</Link></>}>
      {sessionExpired && <p className="mb-4 rounded-lg bg-warning/10 px-3 py-2 text-sm text-warning">Your session ended. Please log in again.</p>}
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field label="Email" name="email" type="email" autoComplete="email" required value={email}
          onChange={(e) => setEmail(e.target.value)} error={form.fieldErrors.email} />
        <Field label="Password" name="password" type="password" autoComplete="current-password" required value={password}
          onChange={(e) => setPassword(e.target.value)} error={form.fieldErrors.password} />
        {form.error && <p role="alert" className="text-sm text-danger">{form.error}</p>}
        <Button type="submit" className="w-full" loading={form.submitting}>Log in</Button>
      </form>
      <div className="my-5 flex items-center gap-3 text-xs text-fg-muted" aria-hidden>
        <span className="h-px flex-1 bg-border" />or<span className="h-px flex-1 bg-border" />
      </div>
      <Button variant="secondary" className="w-full" loading={demo.submitting}
        onClick={() => demo.run(async () => { await loginDemo(); navigate(from, { replace: true }); })}>
        Try the demo account
      </Button>
      <p className="mt-2 text-center text-xs text-fg-muted">Shared account with an example profile and history. No sign-up needed.</p>
      {demo.error && <p role="alert" className="mt-2 text-sm text-danger">{demo.error}</p>}
    </AuthShell>
  );
}

export function RegisterPage() {
  const { user, register } = useAuth();
  const navigate = useNavigate();
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const form = useAuthForm();

  if (user) return <Navigate to="/" replace />;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    form.run(async () => {
      await register(email, password, displayName.trim() || undefined);
      navigate('/', { replace: true });
    });
  };

  return (
    <AuthShell title="Create account" subtitle="Your health information is used only for your own risk estimates."
      footer={<>Already registered? <Link to="/login" className="font-medium text-primary hover:underline">Log in</Link></>}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field label="Name (optional)" name="displayName" autoComplete="nickname" value={displayName}
          onChange={(e) => setDisplayName(e.target.value)} error={form.fieldErrors.displayName} />
        <Field label="Email" name="email" type="email" autoComplete="email" required value={email}
          onChange={(e) => setEmail(e.target.value)} error={form.fieldErrors.email} />
        <Field label="Password" name="password" type="password" autoComplete="new-password" required value={password}
          onChange={(e) => setPassword(e.target.value)} error={form.fieldErrors.password} />
        <p className="-mt-2 text-xs text-fg-muted">At least 8 characters, with a letter and a number.</p>
        {form.error && <p role="alert" className="text-sm text-danger">{form.error}</p>}
        <Button type="submit" className="w-full" loading={form.submitting}>Create account</Button>
      </form>
    </AuthShell>
  );
}
