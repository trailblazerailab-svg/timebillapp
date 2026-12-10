import { formatClock } from '../lib/format';

export function ProgressRing({ seconds, progress, label, finished }: { seconds: number; progress: number; label: string; finished?: boolean }) {
  const r = 88;
  const c = 2 * Math.PI * r;
  const p = Math.min(1, Math.max(0, progress));
  return (
    <div className={finished ? 'ring finished' : 'ring'} role="timer" aria-label={`${label} ${formatClock(seconds)}`}>
      <svg viewBox="0 0 200 200" aria-hidden="true">
        <circle className="ring-track" cx="100" cy="100" r={r} />
        <circle className="ring-bar" cx="100" cy="100" r={r} strokeDasharray={c} strokeDashoffset={c * (1 - p)} transform="rotate(-90 100 100)" />
      </svg>
      <div className="ring-text">
        <span className="ring-clock">{formatClock(seconds)}</span>
        <span className="ring-phase">{label}</span>
      </div>
    </div>
  );
}
