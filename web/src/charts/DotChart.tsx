import { formatDate, monthStarts, thin } from "../format";
import { nearest, Plot, range } from "./Plot";

interface Props {
  label: string;
  points: { time: number; value: number | null; hollow?: boolean }[];
  usual: { low: number; high: number };
  /** Position of the point with a ring. */
  current: number;
  onSelect: (index: number) => void;
}

/** One dot for each heart rate over the usual range. A press opens the closest one. */
export function DotChart({ label, points, usual, current, onSelect }: Props) {
  const known = points.flatMap(({ value, ...point }, index) =>
    value === null ? [] : [{ ...point, value, index }],
  );
  const chosen = known.find((point) => point.index === current);
  const [first, last] = [points[0]?.time ?? 0, points.at(-1)?.time ?? 0];
  const low = Math.floor(Math.min(...known.map((point) => point.value)) / 5) * 5;
  const high = Math.ceil(Math.max(...known.map((point) => point.value)) / 5) * 5;
  const step = high - low > 60 ? 20 : high - low > 25 ? 10 : 5;
  const at = (time: number) => nearest(known, time, (point) => point.time);
  return (
    <Plot
      label={label}
      height={230}
      x={[first, Math.max(last, first + 1)]}
      y={[low, high]}
      xTicks={thin(monthStarts(first, last), 6)}
      yTicks={range(low, high, step).filter((tick) => tick <= high)}
      formatX={(time) => formatDate(time, "month")}
      formatY={String}
      onSelect={(time) => {
        const point = at(time);
        if (point) onSelect(point.index);
      }}
      describe={(time) => {
        const point = at(time);
        return (
          point && {
            x: point.time,
            text: (
              <>
                <b>{formatDate(point.time, "weekdayShort")}</b>
                <br />
                {point.value.toFixed(0)} bpm
              </>
            ),
          }
        );
      }}
    >
      {(x, y, [left, right]) => (
        <>
          <rect
            className="usual"
            x={left}
            width={right - left}
            y={y(usual.high)}
            height={y(usual.low) - y(usual.high)}
          />
          {known.map((point) => (
            <circle
              key={point.index}
              className={`heart ${point.hollow ? "away" : ""}`}
              cx={x(point.time)}
              cy={y(point.value)}
              r={known.length > 200 ? 2.4 : 3.4}
            />
          ))}
          {chosen && <circle className="chosen" cx={x(chosen.time)} cy={y(chosen.value)} r={6.5} />}
        </>
      )}
    </Plot>
  );
}
