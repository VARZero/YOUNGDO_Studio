interface Props {
  label: string;
  value?: number;
  fallback?: number;
  min?: number;
  max?: number;
  ko: boolean;
  onFocus?: () => void;
  onChange: (value: number | undefined) => void;
}
export function Stepper({ label, value, fallback, min = 1, max, ko, onChange, onFocus }: Props) {
  const n = value ?? fallback ?? min;
  return (
    <div className="adjust">
      <button aria-label={label + (ko ? ' 감소' : ' decrease')} disabled={n <= min} onClick={() => onChange(n - 1)}>
        −
      </button>
      <input
        type="number"
        aria-label={label}
        min={min}
        max={max}
        value={value || ''}
        placeholder={fallback?.toString()}
        onFocus={onFocus}
        onChange={(e) => onChange(e.target.value === '' && fallback !== undefined ? undefined : Number(e.target.value))}
      />
      <button
        aria-label={label + (ko ? ' 증가' : ' increase')}
        disabled={max !== undefined && n >= max}
        onClick={() => onChange(n + 1)}
      >
        +
      </button>
    </div>
  );
}
