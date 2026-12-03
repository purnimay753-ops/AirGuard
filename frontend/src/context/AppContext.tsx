import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useTheme } from '../hooks/useTheme';
import { locationsApi, settingsApi } from '../services/endpoints';
import type { DataSource, GeocodingResult, Location, Settings, ThemePreference } from '../types/api';

/**
 * App-wide state shared by every page:
 *  - user settings (data mode, home location, theme, alerts)
 *  - tracked locations and the location currently being viewed
 *  - a `dataVersion` counter that pages include in their fetch dependencies,
 *    so switching LIVE/DEMO or location refetches everything.
 */
interface AppContextValue {
  settings: Settings | null;
  locations: Location[];
  selectedLocation: Location | null;
  dataMode: DataSource;
  loading: boolean;
  error: unknown;
  theme: ThemePreference;
  selectLocation: (id: number) => void;
  addLocation: (result: GeocodingResult) => Promise<Location>;
  setDataMode: (mode: DataSource) => Promise<void>;
  setTheme: (theme: ThemePreference) => void;
  updateSettings: (update: Partial<Omit<Settings, 'updatedAt'>>) => Promise<Settings>;
  reload: () => void;
}

const AppContext = createContext<AppContextValue | null>(null);
const VIEW_KEY = 'airguard.viewLocation';

function readViewLocation(): number | null {
  try {
    const value = Number(localStorage.getItem(VIEW_KEY));
    return Number.isInteger(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [locations, setLocations] = useState<Location[]>([]);
  const [viewLocationId, setViewLocationId] = useState<number | null>(readViewLocation);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);
  const { theme, setTheme: setLocalTheme } = useTheme();

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    Promise.all([settingsApi.get(controller.signal), locationsApi.list(controller.signal)])
      .then(([s, l]) => {
        setSettings(s);
        setLocations(l);
        setError(null);
        if (s.theme !== theme) setLocalTheme(s.theme);
      })
      .catch((err) => {
        if ((err as Error)?.name !== 'AbortError') setError(err);
      })
      .finally(() => !controller.signal.aborted && setLoading(false));
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt]);

  const selectedLocation = useMemo(() => {
    const preferred = viewLocationId ?? settings?.defaultLocationId ?? null;
    return locations.find((l) => l.id === preferred) ?? locations[0] ?? null;
  }, [locations, viewLocationId, settings?.defaultLocationId]);

  const selectLocation = useCallback((id: number) => {
    setViewLocationId(id);
    try {
      localStorage.setItem(VIEW_KEY, String(id));
    } catch {
      /* ignore */
    }
  }, []);

  const updateSettings = useCallback(async (update: Partial<Omit<Settings, 'updatedAt'>>) => {
    const next = await settingsApi.update(update);
    setSettings(next);
    return next;
  }, []);

  const setDataMode = useCallback(async (mode: DataSource) => {
    await updateSettings({ dataMode: mode });
  }, [updateSettings]);

  const setTheme = useCallback((value: ThemePreference) => {
    setLocalTheme(value);
    updateSettings({ theme: value }).catch(() => undefined); // theme still applies locally if saving fails
  }, [setLocalTheme, updateSettings]);

  const addLocation = useCallback(async (result: GeocodingResult) => {
    const { countryCode: _unused, ...payload } = result;
    const location = await locationsApi.add(payload);
    setLocations((prev) => (prev.some((l) => l.id === location.id) ? prev : [...prev, location].sort((a, b) => a.name.localeCompare(b.name))));
    selectLocation(location.id);
    return location;
  }, [selectLocation]);

  const value = useMemo<AppContextValue>(() => ({
    settings,
    locations,
    selectedLocation,
    dataMode: settings?.dataMode ?? 'demo',
    loading,
    error,
    theme,
    selectLocation,
    addLocation,
    setDataMode,
    setTheme,
    updateSettings,
    reload: () => setAttempt((a) => a + 1),
  }), [settings, locations, selectedLocation, loading, error, theme, selectLocation, addLocation, setDataMode, setTheme, updateSettings]);

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
