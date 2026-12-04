"use client";

/** Big − / + stepper with quick-pick buttons for common party sizes. */
export function PartySizePicker({
  value,
  onChange,
  max,
}: {
  value: number;
  onChange: (n: number) => void;
  max: number;
}) {
  const quick = Array.from({ length: Math.min(max, 12) }, (_, i) => i + 1);
  const set = (n: number) => onChange(Math.min(max, Math.max(1, n)));

  return (
    <div className="party-picker">
      <div className="party-label">Party size</div>
      <div className="stepper">
        <button className="btn btn-secondary stepper-btn" onClick={() => set(value - 1)} disabled={value <= 1} aria-label="One fewer guest">
          −
        </button>
        <div className="stepper-value" aria-live="polite">
          {value}
          <span className="stepper-unit">{value === 1 ? "guest" : "guests"}</span>
        </div>
        <button className="btn btn-secondary stepper-btn" onClick={() => set(value + 1)} disabled={value >= max} aria-label="One more guest">
          +
        </button>
      </div>
      <div className="quick-picks">
        {quick.map((n) => (
          <button
            key={n}
            className={`quick-pick ${n === value ? "is-selected" : ""}`}
            onClick={() => set(n)}
          >
            {n}
          </button>
        ))}
      </div>
      <div className="party-hint">Seats up to {max}</div>
    </div>
  );
}
