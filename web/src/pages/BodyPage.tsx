import { DataTable } from "../charts/DataTable";
import { linePath, nearest, Plot, range } from "../charts/Plot";
import { DAY, duration, formatDate, monthStarts, thin, toTime, years } from "../format";
import type { BodyAge, BodyPart, Interval, Report } from "../types";
import { HeartChapter } from "./Chapter";
import { Facts, Missing } from "./Explain";

const whole = (value: number) => value.toFixed(0);
const rounded = (value: number) => (Math.round(value / 100) * 100).toLocaleString("en");

/** The name of each habit, how to write a value of it and what zero years stands for. */
const HABITS: Record<
  BodyPart["habit"],
  { name: string; text: (value: number) => string; zero: (reference: number) => string }
> = {
  heart_rate: {
    name: "Heart rate asleep",
    text: (value) => `${whole(value)} bpm`,
    zero: (value) => `goal ${whole(value)}`,
  },
  steps: {
    name: "Steps and training",
    text: (value) => `${rounded(value)} steps a day`,
    zero: (value) => `goal ${rounded(value)}`,
  },
  strength: {
    name: "Strength training",
    text: (value) => `${whole(value)} min a week`,
    zero: (value) => `goal ${whole(value)}`,
  },
  sleep: {
    name: "Hours of sleep",
    text: (value) => duration(value),
    zero: (value) => `goal ${duration(value)}`,
  },
  regularity: {
    name: "Sleep regularity",
    text: (value) => `${whole(value)} out of 100`,
    zero: (value) => `typical ${whole(value)}`,
  },
  weight: {
    name: "Weight for your height",
    text: (value) => `Body mass index ${value.toFixed(1)}`,
    zero: () => "goal 20 to 25",
  },
};

/** Habits for which the studies find nothing better than the goal. */
const BEST_AT_GOAL: BodyPart["habit"][] = ["strength", "sleep", "weight"];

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
  const { age, body_age: body, difference, parts } = result;
  const has = (habit: BodyPart["habit"]) => parts.some((part) => part.habit === habit);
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
          <p className="soft">
            Years added or taken away. Zero is the goal, or a typical value where nobody recommends
            one. “Goal reached” means that more takes no years away: the studies find no lower risk.
          </p>
          {parts.map((part) => (
            <Part key={part.habit} part={part} reach={reach} />
          ))}
          <p className="soft">Left of the line is younger, right is older.</p>
          {!has("strength") && (
            <p className="soft">Strength training is left out, because no workout was recorded.</p>
          )}
          {!has("weight") && (
            <button type="button" className="plain" onClick={onAge}>
              Add your height and weight
            </button>
          )}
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
            parts overlap, so the real sum is probably closer to zero.
          </p>
          <details className="prose">
            <summary>Body age: method and sources</summary>
            <Facts
              basis={`${result.days} days with steps and heart rate asleep, trips left out. A minute of running, cycling or swimming counts as at least 100 steps, because the strap often records none.`}
              limits="The studies measured heart rate at rest while awake, not asleep. Blood pressure, smoking, illnesses and medicines, which matter more. Strength training that was not recorded. Muscle: the body mass index cannot tell it from fat. The people in the studies were mostly older adults."
              source="The method follows WHOOP, 2025, and Spiegelhalter, 2016. Studies: Zhang et al., 2016; Paluch et al., 2022; Momma et al., 2022; Saint-Maurice et al., 2024; Windred et al., 2024; Global BMI Mortality Collaboration, 2016"
            />
          </details>
        </section>
      </div>
    </>
  );
}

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

/** `reach` is the years at the end of each side, the same for all bars. */
function Part({ part, reach }: { part: BodyPart; reach: number }) {
  const { name, text, zero } = HABITS[part.habit];
  const end = part.years.value;
  const reached = BEST_AT_GOAL.includes(part.habit) && Math.abs(end) < 0.005;
  const x = (value: number) => 165 + (value / reach) * 160;
  return (
    <div className="part">
      <b>{name}</b>
      <b>{reached ? "Goal reached" : `${years(part.years.value)} years`}</b>
      <span className="soft">
        {text(part.value)}, {zero(part.reference)}
      </span>
      <svg viewBox="0 0 330 16" aria-hidden="true">
        <line className="tick" x1={165} x2={165} y1={0} y2={16} />
        {Math.abs(end) >= 0.05 && (
          <rect
            className={end < 0 ? "work" : "free"}
            x={Math.min(x(0), x(end))}
            width={Math.max(2, Math.abs(x(end) - x(0)))}
            y={3}
            height={10}
            rx={4}
          />
        )}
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
            <path
              className="line pulse"
              d={linePath(
                points.map(({ time, value }) => [time, value]),
                x,
                y,
              )}
            />
            <text className="halo" x={left + 6} y={y(0) - 7}>
              Calendar age
            </text>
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
