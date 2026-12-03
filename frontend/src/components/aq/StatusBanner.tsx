import { AlertTriangle, FlaskConical } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useApi } from '../../hooks/useApi';
import { systemApi } from '../../services/endpoints';

/** Shows service problems and a persistent reminder when demo data is in use. */
export function StatusBanner() {
  const { dataMode } = useApp();
  const { data, error } = useApi((signal) => systemApi.status(signal), [], { pollMs: 60_000 });

  const messages: string[] = [];
  if (error) messages.push('Some services are unavailable right now. Data may be out of date.');
  else if (data?.mlService && data.mlService !== 'up') {
    messages.push('Risk estimation is temporarily unavailable. Air-quality monitoring still works.');
  }

  return (
    <>
      {dataMode === 'demo' && (
        <div className="flex items-center gap-2 border-b border-warning/30 bg-warning/10 px-4 py-1.5 text-xs font-medium text-warning">
          <FlaskConical className="h-3.5 w-3.5 shrink-0" aria-hidden />
          DEMO MODE: values are simulated for demonstration and are not real measurements.
        </div>
      )}
      {messages.map((message) => (
        <div key={message} role="status" className="flex items-center gap-2 border-b border-danger/30 bg-danger/10 px-4 py-1.5 text-xs font-medium text-danger">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden />
          {message}
        </div>
      ))}
    </>
  );
}
