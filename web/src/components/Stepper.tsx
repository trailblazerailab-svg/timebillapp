export function Stepper({ label, value, min, max, steps, unit = 'min', zeroLabel, onChange }: {
  label: string; value: number; min: number; max: number; steps: number[]; unit?: string; zeroLabel?: string; onChange: (v: number) => void;
}) {
  const clamp = (n: number) => Math.min(max, Math.max(min, n));
  const down = [...steps].sort((a, b) => b - a);
  const up = [...steps].sort((a, b) => a - b);
  return (
    <div className="stepper" role="group" aria-label={label}>
      <div className="stepper-head">
        <span>{label}</span>
        <strong aria-live="polite">{value === 0 && zeroLabel ? zeroLabel : `${value} ${unit}`}</strong>
      </div>
      <div className="stepper-btns">
        {down.map((s) => (
          <button key={`d${s}`} type="button" className="btn btn-small" aria-label={`${label} minus ${s}`} disabled={value <= min} onClick={() => onChange(clamp(value - s))}>
            −{s}
          </button>
        ))}
        {up.map((s) => (
          <button key={`u${s}`} type="button" className="btn btn-small" aria-label={`${label} plus ${s}`} disabled={value >= max} onClick={() => onChange(clamp(value + s))}>
            +{s}
          </button>
        ))}
      </div>
    </div>
  );
}
