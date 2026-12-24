import { DataTable } from "../charts/DataTable";
import { linePath, nearest, Plot, range } from "../charts/Plot";
import { DAY, formatDate, monthStarts, thin, toTime, years } from "../format";
import type { BodyAge, Interval, Report } from "../types";
import { HeartChapter } from "./Chapter";
import { Facts, Missing } from "./Explain";

export function BodyPage({ report, onAge }: { report: Report; onAge: () => void }) {
  const result = report.body_age;
  return (
    <div className="wrap year body">
      {result.status === "ok" ? (
        <Age result={result} onAge={onAge} />
      ) : (
        <div className="waiting">
          <h1>Body age</h1>
          <Missing reason={result.reason} />
        </div>
      )}
      <HeartChapter rhythm={report.rhythm} />
    </div>
  );
}

function Age({ result, onAge }: { result: BodyAge; onAge: () => void }) {
  const { age, body_age: body, difference } = result;
  const parts = [result.heart_rate, result.steps, result.regularity];
  const reach = Math.max(2, ...parts.map((part) => Math.abs(part.years.value)));
  return (
    <>
      <div className="opening">
        <p>Body age, experimental</p>
        <p className="big">{body ? body.value.toFixed(1) : years(difference.value)}</p>
        <h1>{headline(difference)}</h1>
        <p className="soft">
          {body
            ? `Between ${body.low.toFixed(1)} and ${body.high.toFixed(1)}. Your calendar says ${age}.`
            : `${between(difference)}, compared with your age.`}
        </p>
        {!body && (
          <button type="button" className="plain" onClick={onAge}>
            Add your age
          </button>
        )}
      </div>
      <Ruler age={age} difference={difference} />
      <div className="parts">
        <section className="card chapter">
          <h2>What it is made of</h2>
          <p className="soft">Years added or taken away, compared with typical people.</p>
          <Part
            name="Resting heart rate"
            part={result.heart_rate}
            reach={reach}
            text={(value) => `${value.toFixed(0)} bpm`}
          />
          <Part
            name="Steps"
            part={result.steps}
            reach={reach}
            text={(value) => `${rounded(value)} a day`}
          />
          <Part
            name="Sleep regularity"
            part={result.regularity}
            reach={reach}
            text={(value) => `${value.toFixed(0)} out of 100`}
          />
          <p className="soft">Left of the line is younger, right is older.</p>
        </section>
        <section className="card chapter">
          <h2>How it moved</h2>
          <Trend result={result} />
        </section>
        <section className="card chapter wide">
          <h2>How far to trust it</h2>
          <p>
            It turns published links between habits and mortality into years. It describes groups of
            people, not your organs, and changing a habit does not have to change it as shown. The
            three parts overlap, so the real sum is probably smaller.
          </p>
          <details className="prose">
            <summary>Body age: method and sources</summary>
            <Facts
              basis={`${result.days} days with steps and a resting heart rate, trips left out. Resting means awake, after 5 minutes without a step and an hour after any workout.`}
              limits="Your weight, blood pressure, smoking, illnesses and medicines, which matter more. The people in the studies were mostly older adults."
              source="Spiegelhalter, 2016; Zhang et al., 2016; Paluch et al., 2022; Windred et al., 2024; Ostchega et al., 2011"
            />
          </details>
        </section>
      </div>
    </>
  );
}

const rounded = (value: number) => (Math.round(value / 100) * 100).toLocaleString("en");
const between = ({ low, high }: Interval) => `Between ${years(low)} and ${years(high)} years`;

/** The range decides the words: without a clear side there is no younger or older. */
function headline({ value, low, high }: Interval): string {
  const amount = Math.abs(value).toFixed(1);
  if (high < 0) return `${amount} years younger than your calendar says`;
  if (low > 0) return `${amount} years older than your calendar says`;
  return "About as old as your calendar says";
}

const [WIDTH, HEIGHT] = [400, 84];

/** The calendar age and the body age with its range on one line. */
function Ruler({ age, difference }: { age: number | null; difference: Interval }) {
  const reach = Math.max(6, Math.ceil(Math.max(-difference.low, difference.high)) + 1);
  const x = (years: number) => WIDTH / 2 + (years / reach) * (WIDTH / 2 - 14);
  const ticks = range(-reach, reach, 1);
  const every = reach > 8 ? 4 : 2;
  const name = (tick: number) => (age === null ? years(tick, 0) : String(age + tick));
  const left = difference.value < 0;
  return (
    <svg
      className="ruler"
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      role="img"
      aria-label="Your body age and its range next to your calendar age"
    >
      {ticks.map((tick) => (
        <g key={tick}>
          <line className="tick" x1={x(tick)} x2={x(tick)} y1={tick % every ? 42 : 36} y2={54} />
          {tick % every === 0 && (
            <text x={x(tick)} y={76} textAnchor="middle">
              {name(tick)}
            </text>
          )}
        </g>
      ))}
      <rect
        className="spread"
        x={x(difference.low)}
        width={x(difference.high) - x(difference.low)}
        y={38}
        height={16}
        rx={8}
      />
      <line className="average" x1={x(0)} x2={x(0)} y1={20} y2={54} />
      <circle className="total" cx={x(difference.value)} cy={46} r={8} />
      <text
        className="strong"
        x={x(0) + (left ? 7 : -7)}
        y={27}
        textAnchor={left ? "start" : "end"}
      >
        Calendar
      </text>
      <text
        className="strong"
        x={
          Math.min(x(difference.value), x(0) - 7) * Number(left) +
          Math.max(x(difference.value), x(0) + 7) * Number(!left)
        }
        y={27}
        textAnchor={left ? "end" : "start"}
      >
        Body
      </text>
    </svg>
  );
}

function Part(props: {
  name: string;
  part: BodyAge["steps"];
  /** Years at the end of each bar's side, the same for all three. */
  reach: number;
  text: (value: number) => string;
}) {
  const { name, part, reach, text } = props;
  const end = part.years.value;
  const x = (value: number) => 165 + (value / reach) * 160;
  return (
    <div className="part">
      <b>{name}</b>
      <b>{years(part.years.value)} years</b>
      <span className="soft">
        {text(part.value)}, typical {text(part.typical)}
      </span>
      <svg viewBox="0 0 330 16" aria-hidden="true">
        <line className="tick" x1={165} x2={165} y1={0} y2={16} />
        <rect
          className={end < 0 ? "work" : "free"}
          x={Math.min(x(0), x(end))}
          width={Math.max(2, Math.abs(x(end) - x(0)))}
          y={3}
          height={10}
          rx={4}
        />
      </svg>
    </div>
  );
}

function Trend({ result }: { result: BodyAge }) {
  const points = result.trend.map(({ date, value }) => ({ time: toTime(date), value }));
  const known = points.flatMap(({ time, value }) => (value === null ? [] : [{ time, value }]));
  const [first, last] = [points[0], points.at(-1)];
  if (!first || !last || known.length < 2) return <p>Not enough days for a trend.</p>;
  const values = known.map((point) => point.value);
  const low = Math.floor(Math.min(0, ...values)) - 1;
  const high = Math.ceil(Math.max(0, ...values)) + 1;
  return (
    <figure>
      <figcaption>Difference in years, over the previous 28 days</figcaption>
      <Plot
        label="Line chart of the difference between body age and calendar age"
        height={230}
        x={[first.time, last.time]}
        y={[low, high]}
        xTicks={thin(monthStarts(first.time, last.time), 5)}
        yTicks={range(low, high, high - low > 6 ? 2 : 1)}
        formatX={(time) => formatDate(time, "month")}
        formatY={(value) => years(value, 0)}
        describe={(time) => {
          const point = nearest(known, time, (item) => item.time);
          return (
            point && {
              x: point.time,
              text: (
                <>
                  <b>{formatDate(point.time)}</b>
                  <br />
                  {years(point.value)} years
                </>
              ),
            }
          );
        }}
      >
        {(x, y, [left, right]) => (
          <>
            <line className="mean" x1={left} x2={right} y1={y(0)} y2={y(0)} />
            <text className="halo" x={left + 6} y={y(0) - 7}>
              Calendar age
            </text>
            <path
              className="line pulse"
              d={linePath(
                points.map(({ time, value }) => [time, value]),
                x,
                y,
              )}
            />
          </>
        )}
      </Plot>
      <DataTable
        head={["Until", "Difference"]}
        rows={known
          .filter((point) => (last.time - point.time) % (28 * DAY) === 0)
          .map((point) => [formatDate(point.time), `${years(point.value)} years`])}
      />
    </figure>
  );
}
