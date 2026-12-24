import type { Interval } from "../types";

/** Small pictures for the tiles. The chapters have the full charts, so these have no labels. */
const [WIDTH, HEIGHT] = [150, 44];

const Picture = ({ children }: { children: React.ReactNode }) => (
  <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} aria-hidden="true">
    {children}
  </svg>
);

export function MiniLine({ values }: { values: (number | null)[] }) {
  const known = values.flatMap((value, index) => (value === null ? [] : [{ value, index }]));
  if (known.length < 2) return null;
  const low = Math.min(...known.map((point) => point.value));
  const high = Math.max(...known.map((point) => point.value));
  const x = (index: number) => 3 + (index / (values.length - 1)) * (WIDTH - 10);
  const y = (value: number) => HEIGHT - 6 - ((value - low) / (high - low || 1)) * (HEIGHT - 12);
  const last = known.at(-1) as (typeof known)[number];
  const path = known.map(({ index, value }, position) => {
    const gap = position === 0 || known[position - 1]?.index !== index - 1;
    return `${gap ? "M" : "L"}${x(index).toFixed(1)} ${y(value).toFixed(1)}`;
  });
  return (
    <Picture>
      <path className="line pulse" d={path.join("")} />
      <circle className="total" cx={x(last.index)} cy={y(last.value)} r={4} />
    </Picture>
  );
}

export function MiniAge({ difference }: { difference: Interval }) {
  const { value, low, high } = difference;
  const reach = Math.max(3, -low, high);
  const x = (years: number) => WIDTH / 2 + (years / reach) * (WIDTH / 2 - 9);
  return (
    <Picture>
      <rect className="track" x={2} width={WIDTH - 4} y={20} height={6} rx={3} />
      <rect className="spread" x={x(low)} width={x(high) - x(low)} y={16} height={14} rx={7} />
      <line className="average" x1={x(0)} x2={x(0)} y1={10} y2={36} />
      <circle className="work" cx={x(value)} cy={23} r={7} />
    </Picture>
  );
}

export function MiniBars({ values, target }: { values: (number | null)[]; target: number }) {
  const top = Math.max(target, ...values.map((value) => value ?? 0)) * 1.05;
  const step = WIDTH / values.length;
  return (
    <Picture>
      {values.map((value, index) => (
        <rect
          key={index}
          className="work"
          x={index * step + 1}
          width={step - 3}
          y={HEIGHT * (1 - (value ?? 0) / top)}
          height={(HEIGHT * (value ?? 0)) / top}
          rx={2.5}
        />
      ))}
      <line
        className="mean"
        x1={0}
        x2={WIDTH}
        y1={HEIGHT * (1 - target / top)}
        y2={HEIGHT * (1 - target / top)}
      />
    </Picture>
  );
}
