import { useCallback, useEffect, useState } from 'react';
import type { ThemePreference } from '../types/api';

const KEY = 'airguard.theme';

function readPreference(): ThemePreference {
  try {
    const value = localStorage.getItem(KEY);
    return value === 'light' || value === 'dark' || value === 'system' ? value : 'system';
  } catch {
    return 'system';
  }
}

function apply(preference: ThemePreference) {
  const dark = preference === 'dark' ||
    (preference === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark', dark);
}

/** Light / dark / system theme, remembered in this browser (and synced to settings by the caller). */
export function useTheme() {
  const [preference, setPreference] = useState<ThemePreference>(readPreference);

  useEffect(() => {
    apply(preference);
    if (preference !== 'system') return;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const listener = () => apply('system');
    media.addEventListener('change', listener);
    return () => media.removeEventListener('change', listener);
  }, [preference]);

  const setTheme = useCallback((value: ThemePreference) => {
    try {
      localStorage.setItem(KEY, value);
    } catch {
      /* ignore */
    }
    setPreference(value);
  }, []);

  const isDark = typeof document !== 'undefined' && document.documentElement.classList.contains('dark');
  return { theme: preference, setTheme, isDark };
}
