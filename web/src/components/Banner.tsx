import type { ReactNode } from 'react';

export function Banner({ kind, children, onRetry }: { kind: 'error' | 'success' | 'info'; children: ReactNode; onRetry?: () => void }) {
  return (
    <div className={`banner banner-${kind}`} role={kind === 'error' ? 'alert' : 'status'}>
      <span>{children}</span>
      {onRetry && (
        <button type="button" className="btn btn-link" onClick={onRetry}>Retry</button>
      )}
    </div>
  );
}

export function Loading({ label = 'Loading' }: { label?: string }) {
  return <p className="loading" role="status">{label}…</p>;
}
