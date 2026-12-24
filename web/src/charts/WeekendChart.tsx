import { clock } from "../format";
import type { SocialJetLag } from "../types";
import { useWidth } from "./useWidth";

const ROW = 84;

/** The middle of every night, in one row for workdays and one for free days. */
export function WeekendChart({ result }: { result: SocialJetLag }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const hours = result.nights.map((night) => night.midpoint);
  const [from, to] = [Math.min(...hours) - 0.2, Math.max(...hours) + 0.2];
  const x = (hour: number) => 6 + ((hour - from) / (to - from)) * (width - 12);
  const rows = [
    { free: false, name: "Workdays", mean: result.work_midpoint, top: 24 },
    { free: true, name: "Free days", mean: result.free_midpoint, top: 24 + ROW },
  ];
  const [start, end] = [x(result.work_midpoint), x(result.free_midpoint)];
  const forward = Math.sign(end - start);
  return (
    <div ref={ref}>
      {width > 0 && (
        <svg
          height={2 * ROW + 14}
          viewBox={`0 0 ${width} ${2 * ROW + 14}`}
          role="img"
          aria-label={`Middle of the night: ${clock(result.work_midpoint)} before workdays, ${clock(result.free_midpoint)} before free days`}
        >
          {rows.map(({ free, name, mean, top }) => (
            <g key={name}>
              <text className="strong" x={0} y={top - 8}>
                {name}
              </text>
              {result.nights
                .filter((night) => night.free === free)
                .map((night, index) => {
                  // Spread over the row in a fixed pattern, so that nights at one time stay visible
                  const [cx, cy] = [x(night.midpoint), top + 4 + ((index * 13) % 37)];
                  return free ? (
                    <path
                      key={night.date}
                      className="dot free"
                      d={`M${cx} ${cy - 4}l4 4-4 4-4-4z`}
                    />
                  ) : (
                    <circle key={night.date} className="dot work" cx={cx} cy={cy} r={2.8} />
                  );
                })}
              <line className="average" x1={x(mean)} x2={x(mean)} y1={top - 2} y2={top + 44} />
              <text
                className="strong halo"
                x={Math.min(Math.max(x(mean), 100), width - 20)}
                y={top - 8}
                textAnchor="middle"
              >
                {clock(mean)}
              </text>
            </g>
          ))}
          {Math.abs(end - start) > 16 && (
            <path
              className="shift"
              d={`M${start} ${ROW - 6}H${end}m${-7 * forward} -5l${7 * forward} 5l${-7 * forward} 5`}
            />
          )}
        </svg>
      )}
    </div>
  );
}
