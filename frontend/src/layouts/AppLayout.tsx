import {
  Activity,
  BarChart3,
  Bell,
  CloudSun,
  HeartPulse,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Monitor,
  Moon,
  Settings as SettingsIcon,
  Sun,
  User,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { LocationPicker } from '../components/aq/LocationPicker';
import { ModeToggle } from '../components/aq/ModeToggle';
import { StatusBanner } from '../components/aq/StatusBanner';
import { cx, ErrorState, Spinner } from '../components/ui';
import { useApp } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import { useApi } from '../hooks/useApi';
import { alertsApi } from '../services/endpoints';
import type { ThemePreference } from '../types/api';
import { onAlertsChanged } from '../utils/events';

interface NavItem {
  to: string;
  label: string;
  icon: typeof Activity;
  ready: boolean;     // pages built in later phases are shown but disabled
}

const NAV: NavItem[] = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, ready: true },
  { to: '/air-quality', label: 'Air Quality', icon: CloudSun, ready: true },
  { to: '/health-risk', label: 'Health Risk', icon: HeartPulse, ready: true },
  { to: '/history', label: 'History', icon: History, ready: true },
  { to: '/analytics', label: 'Analytics', icon: BarChart3, ready: true },
  { to: '/alerts', label: 'Alerts', icon: Bell, ready: true },
  { to: '/profile', label: 'Profile', icon: User, ready: true },
  { to: '/settings', label: 'Settings', icon: SettingsIcon, ready: true },
];

const THEME_ICONS: Record<ThemePreference, typeof Sun> = { light: Sun, dark: Moon, system: Monitor };
const NEXT_THEME: Record<ThemePreference, ThemePreference> = { system: 'light', light: 'dark', dark: 'system' };

function Sidebar({ unread, onNavigate }: { unread: number; onNavigate?: () => void }) {
  return (
    <nav aria-label="Main" className="flex flex-col gap-1 p-3">
      {NAV.map(({ to, label, icon: Icon, ready }) =>
        ready ? (
          <NavLink
            key={to}
            to={to}
            end={to === '/'}
            onClick={onNavigate}
            className={({ isActive }) => cx(
              'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
              isActive ? 'bg-primary/10 text-primary' : 'text-fg-muted hover:bg-surface-2 hover:text-fg',
            )}
          >
            <Icon className="h-4 w-4" aria-hidden />
            <span className="flex-1">{label}</span>
            {to === '/alerts' && unread > 0 && (
              <span className="rounded-full bg-danger px-1.5 text-[11px] font-semibold text-white">{unread}</span>
            )}
          </NavLink>
        ) : (
          <span key={to} aria-disabled className="flex cursor-not-allowed items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-fg-muted/60">
            <Icon className="h-4 w-4" aria-hidden />
            <span className="flex-1">{label}</span>
            <span className="rounded bg-surface-2 px-1.5 text-[10px] font-semibold uppercase">Soon</span>
          </span>
        ),
      )}
    </nav>
  );
}

function Brand() {
  return (
    <div className="flex items-center gap-2 px-5 py-4">
      <img src="/favicon.svg" alt="" className="h-7 w-7" />
      <span className="text-lg font-semibold tracking-tight">AirGuard</span>
    </div>
  );
}

export function AppLayout() {
  const { user, logout } = useAuth();
  const { loading, error, reload, theme, setTheme, dataMode, selectedLocation } = useApp();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const routeLocation = useLocation();
  const unread = useApi((signal) => alertsApi.list({ unread: true, limit: 1 }, signal), [dataMode, selectedLocation?.id], { pollMs: 60_000 });
  const ThemeIcon = THEME_ICONS[theme];

  useEffect(() => setDrawerOpen(false), [routeLocation.pathname]);
  useEffect(() => onAlertsChanged(unread.reload), [unread.reload]);

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[15rem_1fr]">
      {/* Desktop sidebar */}
      <aside className="sticky top-0 hidden h-screen border-r border-border bg-surface lg:flex lg:flex-col">
        <Brand />
        <Sidebar unread={unread.data?.unread ?? 0} />
        <div className="mt-auto border-t border-border p-3 text-xs text-fg-muted">
          <p className="truncate px-2" title={user?.email}>{user?.displayName ?? user?.email}</p>
          <button onClick={logout} className="mt-1 flex w-full items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-surface-2 hover:text-fg">
            <LogOut className="h-3.5 w-3.5" aria-hidden /> Log out
          </button>
        </div>
      </aside>

      {/* Mobile drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation">
          <div className="absolute inset-0 bg-black/40" onClick={() => setDrawerOpen(false)} />
          <aside className="absolute inset-y-0 left-0 flex w-64 flex-col bg-surface shadow-xl animate-fade-in">
            <div className="flex items-center justify-between pr-3">
              <Brand />
              <button onClick={() => setDrawerOpen(false)} aria-label="Close menu" className="rounded-lg p-2 hover:bg-surface-2"><X className="h-5 w-5" /></button>
            </div>
            <Sidebar unread={unread.data?.unread ?? 0} onNavigate={() => setDrawerOpen(false)} />
            <button onClick={logout} className="mx-3 mt-auto mb-4 flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-fg-muted hover:bg-surface-2">
              <LogOut className="h-4 w-4" aria-hidden /> Log out
            </button>
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-col">
        <header className="sticky top-0 z-30 border-b border-border bg-surface/90 backdrop-blur">
          <div className="flex flex-wrap items-center gap-2 px-4 py-2.5 sm:px-6">
            <button onClick={() => setDrawerOpen(true)} aria-label="Open menu" className="rounded-lg p-2 hover:bg-surface-2 lg:hidden">
              <Menu className="h-5 w-5" />
            </button>
            <LocationPicker />
            <div className="ml-auto flex items-center gap-2">
              <ModeToggle />
              <button
                onClick={() => setTheme(NEXT_THEME[theme])}
                aria-label={`Theme: ${theme}. Switch to ${NEXT_THEME[theme]}`}
                title={`Theme: ${theme}`}
                className="rounded-lg p-2 text-fg-muted hover:bg-surface-2 hover:text-fg"
              >
                <ThemeIcon className="h-4 w-4" />
              </button>
            </div>
          </div>
          <StatusBanner />
          {user?.isDemo && (
            <div className="border-b border-primary/30 bg-primary/10 px-4 py-1.5 text-xs font-medium text-primary">
              You are exploring the shared demo account. Estimates you run are visible to other demo visitors.{' '}
              <button onClick={logout} className="underline">Create your own free account</button> to save a private profile.
            </div>
          )}
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6">
          {loading ? <Spinner label="Loading your settings" /> : error ? (
            <ErrorState error={error} onRetry={reload} />
          ) : <Outlet />}
        </main>

        <footer className="border-t border-border px-6 py-4 text-center text-xs text-fg-muted">
          AirGuard provides model-estimated respiratory risk for educational purposes. It is not a medical diagnosis.
        </footer>
      </div>
    </div>
  );
}
