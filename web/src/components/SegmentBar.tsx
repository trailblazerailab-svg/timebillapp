import { buildSegments, summarize } from '../lib/pomodoro';

export function SegmentBar({ totalMin, workMin, breakMin }: { totalMin: number; workMin: number; breakMin: number }) {
  const segs = buildSegments(totalMin, workMin, breakMin);
  const s = summarize(segs);
  if (segs.length === 0) return <p className="muted">Set a total time and work length to preview the segments.</p>;
  return (
    <div>
      <div className="segbar" role="img" aria-label={`${s.workBlocks} work blocks, ${s.workMinutes} minutes of work and ${s.breakMinutes} minutes of breaks`}>
        {segs.map((g, i) => (
          <span key={i} className={g.kind === 'work' ? 'seg-work' : 'seg-break'} style={{ flexGrow: g.minutes }} />
        ))}
      </div>
      <p className="muted small">
        {s.workBlocks} work {s.workBlocks === 1 ? 'block' : 'blocks'} ({s.workMinutes} min) and {s.breakMinutes} min of breaks
      </p>
    </div>
  );
}
