import { useEffect, useRef, useState } from 'react';

interface FieldProps {
  label: string;
  value: string | number;
  type?: 'text' | 'number' | 'color';
  step?: number;
  min?: number;
  max?: number;
  disabled?: boolean;
  /** The input keeps its aria-label; the visible caption is dropped where a row already names it. */
  hideLabel?: boolean;
  /** Applies the raw text. Returns false when the edit was rejected, so the field reverts. */
  onCommit: (raw: string) => boolean;
}

/** Text or number input that commits on blur/Enter, so each edit is one undo step, not one per key. */
export function Field({ label, value, type = 'text', step, min, max, disabled, hideLabel, onCommit }: FieldProps) {
  const shown = typeof value === 'number' ? formatNumber(value) : value;
  const [draft, setDraft] = useState(shown);
  // The last text that is known to be applied. Blur after Enter must not re-apply it.
  const applied = useRef(shown);
  useEffect(() => {
    applied.current = shown;
    setDraft(shown);
  }, [shown]);

  const commit = () => {
    if (draft === applied.current) return;
    if (onCommit(draft)) applied.current = draft;
    else setDraft(applied.current);
  };

  return (
    <label className="field">
      {!hideLabel && <span>{label}</span>}
      <input
        aria-label={label}
        type={type}
        value={draft}
        step={step}
        min={min}
        max={max}
        disabled={disabled}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit();
        }}
      />
    </label>
  );
}

/** Up to three decimals, so 0.5 stays 0.5 and 1/3 does not print 15 digits. */
export function formatNumber(n: number): string {
  return String(Math.round(n * 1000) / 1000);
}
