import { Check, ChevronDown, Loader2, MapPin, Plus, Search } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { errorMessage } from '../../services/api';
import { locationsApi } from '../../services/endpoints';
import type { GeocodingResult } from '../../types/api';
import { cx } from '../ui';

/** Choose a tracked city, or search for any city and start tracking it. */
export function LocationPicker() {
  const { locations, selectedLocation, selectLocation, addLocation, settings } = useApp();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<GeocodingResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [adding, setAdding] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  // Close when clicking outside or pressing Escape
  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => !rootRef.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  // Debounced search for cities that are not tracked yet
  useEffect(() => {
    const q = query.trim();
    setError(null);
    if (q.length < 2) {
      setResults([]);
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setSearching(true);
      locationsApi.search(q, controller.signal)
        .then(setResults)
        .catch((err) => (err as Error).name !== 'AbortError' && setError(errorMessage(err)))
        .finally(() => !controller.signal.aborted && setSearching(false));
    }, 350);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [query]);

  const filtered = locations.filter((l) => l.name.toLowerCase().includes(query.trim().toLowerCase()));
  const untracked = results.filter((r) => !locations.some((l) => Math.abs(l.latitude - r.latitude) < 0.01 && Math.abs(l.longitude - r.longitude) < 0.01));

  async function add(result: GeocodingResult) {
    const key = `${result.latitude},${result.longitude}`;
    setAdding(key);
    try {
      await addLocation(result);
      setOpen(false);
      setQuery('');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setAdding(null);
    }
  }

  return (
    <div className="relative" ref={rootRef}>
      <button
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className="inline-flex max-w-[14rem] items-center gap-2 rounded-lg border border-border bg-surface px-3 py-1.5 text-sm font-medium hover:bg-surface-2"
      >
        <MapPin className="h-4 w-4 shrink-0 text-primary" aria-hidden />
        <span className="truncate">{selectedLocation?.name ?? 'Select location'}</span>
        <ChevronDown className="h-4 w-4 shrink-0 text-fg-muted" aria-hidden />
      </button>

      {open && (
        <div className="absolute left-0 z-40 mt-2 w-[min(20rem,calc(100vw-2rem))] rounded-xl border border-border bg-surface p-2 shadow-lg animate-fade-in">
          <label className="relative block">
            <span className="sr-only">Search city</span>
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-fg-muted" aria-hidden />
            <input autoFocus className="input pl-8" placeholder="Search a city…" value={query} onChange={(e) => setQuery(e.target.value)} />
          </label>

          <ul role="listbox" className="mt-2 max-h-72 overflow-y-auto">
            {filtered.map((l) => (
              <li key={l.id}>
                <button
                  role="option"
                  aria-selected={l.id === selectedLocation?.id}
                  onClick={() => { selectLocation(l.id); setOpen(false); setQuery(''); }}
                  className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-sm hover:bg-surface-2"
                >
                  <span>
                    {l.name}
                    <span className="ml-1 text-xs text-fg-muted">{l.state}</span>
                    {settings?.defaultLocationId === l.id && <span className="ml-2 text-[10px] font-semibold uppercase text-primary">Home</span>}
                  </span>
                  {l.id === selectedLocation?.id && <Check className="h-4 w-4 text-primary" aria-hidden />}
                </button>
              </li>
            ))}
            {query.trim().length >= 2 && (
              <li className="mt-1 border-t border-border px-2.5 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wide text-fg-muted">
                Add a new city {searching && <Loader2 className="ml-1 inline h-3 w-3 animate-spin" aria-hidden />}
              </li>
            )}
            {untracked.map((r) => {
              const key = `${r.latitude},${r.longitude}`;
              return (
                <li key={key}>
                  <button onClick={() => add(r)} disabled={adding !== null}
                    className={cx('flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-sm hover:bg-surface-2 disabled:opacity-60')}>
                    <span>{r.name} <span className="text-xs text-fg-muted">{[r.state, r.country].filter(Boolean).join(', ')}</span></span>
                    {adding === key ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Plus className="h-4 w-4 text-fg-muted" aria-hidden />}
                  </button>
                </li>
              );
            })}
            {query.trim().length >= 2 && !searching && untracked.length === 0 && !error && (
              <li className="px-2.5 py-2 text-xs text-fg-muted">No other matching cities.</li>
            )}
          </ul>
          {error && <p className="px-2.5 py-1 text-xs text-danger" role="alert">{error}</p>}
        </div>
      )}
    </div>
  );
}
