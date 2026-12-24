import { clock } from "../format";
import type { Chronotype } from "../types";

const [WIDTH, HEIGHT] = [360, 96];
const [FROM, TO] = [1, 7.5];
const x = (hour: number) =>
  12 + ((Math.min(TO, Math.max(FROM, hour)) - FROM) / (TO - FROM)) * (WIDTH - 24);

/** Where the middle of the night falls among the groups of the study. */
export function BirdScale({ result }: { result: Chronotype }) {
  const { value, low, high } = result.midpoint;
  const { first_quarter: early, last_quarter: late } = result;
  const groups = [
    { from: FROM, to: early, name: "1 in 4" },
    { from: early, to: late, name: "Half of people" },
    { from: late, to: TO, name: "1 in 4" },
  ];
  return (
    <figure>
      <figcaption>The middle of sleep on free days</figcaption>
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        role="img"
        aria-label={`Yours is ${clock(value)}. Half of the people are between ${clock(early)} and ${clock(late)}.`}
      >
        {groups.map(({ from, to, name }, index) => (
          <g key={from}>
            <rect
              className={index === 1 ? "middle" : "track"}
              x={x(from) + 1}
              width={x(to) - x(from) - 2}
              y={42}
              height={16}
              rx={5}
            />
            <text x={(x(from) + x(to)) / 2} y={92} textAnchor="middle">
              {name}
            </text>
          </g>
        ))}
        {[early, late].map((hour) => (
          <text key={hour} x={x(hour)} y={74} textAnchor="middle">
            {clock(hour)}
          </text>
        ))}
        <rect className="spread" x={x(low)} width={x(high) - x(low)} y={38} height={24} rx={5} />
        <line className="average" x1={x(value)} x2={x(value)} y1={26} y2={64} />
        <text className="strong" x={x(value)} y={18} textAnchor="middle">
          You, {clock(value)}
        </text>
      </svg>
    </figure>
  );
}
