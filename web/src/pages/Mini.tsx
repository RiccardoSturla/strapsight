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

export function MiniShift({ from, to }: { from: number; to: number }) {
  const middle = (from + to) / 2;
  const reach = Math.max(2, Math.abs(to - from));
  const x = (hour: number) => WIDTH / 2 + ((hour - middle) / reach) * (WIDTH - 40);
  return (
    <Picture>
      <line className="shift" x1={x(from)} x2={x(to)} y1={22} y2={22} />
      <circle className="work" cx={x(from)} cy={22} r={8} />
      <path className="free" d={`M${x(to)} 12l10 10-10 10-10-10z`} />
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
