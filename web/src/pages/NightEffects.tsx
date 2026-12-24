import type { NightEffects as Effects, Interval, NotCalculable } from "../types";
import { Facts } from "./Explain";

const [WIDTH, HEIGHT] = [330, 26];

/** Which days come before nights with a faster or a calmer heart. */
export function NightEffects({ result }: { result: Effects | NotCalculable }) {
  return (
    <section className="card chapter wide">
      <h2>What moved your nights</h2>
      {result.status === "ok" ? (
        <Comparison result={result} />
      ) : (
        <p>Not enough data for this comparison. Found {result.reason}.</p>
      )}
    </section>
  );
}

function Comparison({ result }: { result: Effects }) {
  const { effects, nights, many_steps: steps } = result;
  const names = {
    workout: "After a day with a workout",
    late: "Falling asleep an hour or more later than usual",
    steps: `After a day with at least ${steps?.toLocaleString("en", { maximumFractionDigits: 0 })} steps`,
  };
  const reach = Math.max(
    2,
    ...effects.flatMap(({ difference }) => [-difference.low, difference.high]),
  );
  return (
    <>
      <p>
        Your heart rate asleep after some days, compared with your other nights of the same weeks.
      </p>
      {effects.map(({ cause, difference, nights: count }) => (
        <div key={cause} className="part">
          <b>{names[cause]}</b>
          <b>{verdict(difference)}</b>
          <span className="soft">
            {count} nights, between {beats(difference.low)} and {beats(difference.high)} bpm
          </span>
          <Range difference={difference} reach={reach} />
        </div>
      ))}
      <p className="soft">
        The dot is the difference and the bar is its range. Left of the line is calmer, right is
        faster. A bar that touches the line means no clear effect.
      </p>
      <details className="prose">
        <summary>What moved your nights: method and limits</summary>
        <Facts
          basis={`${nights} nights at home. The kinds of day are compared together, so that a late evening after a workout does not count twice.`}
          limits="The cause. Days with a workout can differ in other ways, such as dinner, alcohol or stress, which the export does not have."
          source="Our own comparison: least squares on nights without their monthly trend"
        />
      </details>
    </>
  );
}

const beats = (value: number) =>
  `${value.toFixed(1) === "0.0" || value.toFixed(1) === "-0.0" ? "" : value < 0 ? "\u2212" : "+"}${Math.abs(value).toFixed(1)}`;

/** Only a range on one side of zero has a direction. */
function verdict({ value, low, high }: Interval): string {
  if (low <= 0 && high >= 0) return "No clear effect";
  return `${Math.abs(value).toFixed(1)} bpm ${value < 0 ? "calmer" : "faster"}`;
}

function Range({ difference, reach }: { difference: Interval; reach: number }) {
  const { value, low, high } = difference;
  const x = (bpm: number) => WIDTH / 2 + (bpm / reach) * (WIDTH / 2 - 10);
  return (
    <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} aria-hidden="true">
      <line className="tick" x1={x(0)} x2={x(0)} y1={0} y2={HEIGHT} />
      <rect className="spread" x={x(low)} width={x(high) - x(low)} y={9} height={8} rx={4} />
      <circle className="work" cx={x(value)} cy={HEIGHT / 2} r={7} />
    </svg>
  );
}
