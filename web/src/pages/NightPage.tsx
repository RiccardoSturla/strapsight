import type { ReactNode } from "react";
import { linePath, nearest, Plot, range } from "../charts/Plot";
import { StageChart, stageHours } from "../charts/StageChart";
import { clock, duration, formatDate, monthStarts, thin, toTime } from "../format";
import type { NightDetail, NotCalculable, Report, UsualHeartRate } from "../types";
import { NightEffects } from "./NightEffects";

interface Props {
  report: Report;
  /** The night to show, by date of waking up. The last one if missing. */
  date: string | null;
  onDate: (date: string) => void;
}

type Usual = UsualHeartRate | NotCalculable;

export function NightPage({ report, date, onDate }: Props) {
  const { nights, usual_heart_rate: usual } = report;
  const found = nights.findIndex((night) => night.date === date);
  const index = found < 0 ? nights.length - 1 : found;
  const night = nights[index];
  if (!night) return null;
  const start = (Date.parse(`${night.start}Z`) - toTime(night.date)) / 3_600_000;
  const end = (Date.parse(`${night.end}Z`) - toTime(night.date)) / 3_600_000;
  const choose = (next: number) => {
    const other = nights[next];
    if (other) onDate(other.date);
  };
  const awake = stageHours(night, "WAKE");
  const asleep = ["LIGHT", "DEEP", "REM"].reduce((sum, key) => sum + stageHours(night, key), 0);

  return (
    <div className="wrap year nightly">
      <div className="picker">
        <button
          type="button"
          aria-label="Previous night"
          disabled={index === 0}
          onClick={() => choose(index - 1)}
        >
          ‹
        </button>
        <label>
          <span>{formatDate(toTime(night.date), "weekday")}</span>
          <input
            type="date"
            aria-label="Night, by date of waking up"
            min={nights[0]?.date}
            max={nights.at(-1)?.date}
            value={night.date}
            onChange={(event) => {
              const time = toTime(event.target.value);
              const next = nearest(nights, time, (other) => toTime(other.date));
              if (Number.isFinite(time) && next) onDate(next.date);
            }}
          />
        </label>
        <button
          type="button"
          aria-label="Next night"
          disabled={index === nights.length - 1}
          onClick={() => choose(index + 1)}
        >
          ›
        </button>
      </div>
      <div className="opening">
        <h1>{headline(night, usual)}</h1>
        <p className="soft">
          {clock(start)} to {clock(end)}
          {night.away && ", away from home"}. {lowest(night, start, end)}
        </p>
      </div>
      <dl className="facts">
        <Fact name="Asleep">{duration(asleep)}</Fact>
        <Fact name="Awake">{duration(awake)}</Fact>
        <Fact name="Heart rate">
          {night.heart_rate === null ? "None" : `${night.heart_rate.toFixed(0)} bpm`}
        </Fact>
      </dl>
      <div className="parts">
        <section className="card chapter">
          <h2>Heart rate asleep</h2>
          <NightCurve report={report} night={night} start={start} />
          {usual.status === "ok" && (
            <p className="soft">
              The band is where your heart rate is at that point in 8 of 10 nights at home.
            </p>
          )}
        </section>
        <section className="card chapter">
          <h2>Stages</h2>
          <StageChart night={night} start={start} />
          <p className="soft">
            {["Deep", "REM", "Light"]
              .map((name) => `${name} ${duration(stageHours(night, name.toUpperCase()))}`)
              .join(", ")}
            . Estimated by the strap, not by Strapsight: a wrist can only guess them.
          </p>
        </section>
        <section className="card chapter wide">
          <h2>Every night of your heart</h2>
          {usual.status === "ok" ? (
            <>
              <p>
                In 8 of 10 nights it beats between {usual.low.toFixed(0)} and{" "}
                {usual.high.toFixed(0)} times a minute while you sleep.
              </p>
              <AllNights nights={nights} usual={usual} current={night} onDate={onDate} />
              <p className="soft">Select a point to open that night.</p>
            </>
          ) : (
            <p>Not enough data for your usual range. Found {usual.reason}.</p>
          )}
        </section>
        <NightEffects result={report.night_effects} />
      </div>
    </div>
  );
}

const Fact = ({ name, children }: { name: string; children: ReactNode }) => (
  <div>
    <dt className="soft">{name}</dt>
    <dd>{children}</dd>
  </div>
);

function headline(night: NightDetail, usual: Usual): string {
  if (night.heart_rate === null) return "A night without enough heart rate";
  if (usual.status !== "ok") return "Your heart during the night";
  if (night.heart_rate > usual.high) return "Your heart beat faster than usual";
  if (night.heart_rate < usual.low) return "Your heart was calmer than usual";
  return "A usual night for your heart";
}

function lowest({ lowest: rate, lowest_hour: hour }: NightDetail, start: number, end: number) {
  if (rate === null || hour === null) return "";
  const half = hour < (end - start) / 2 ? "first" : "second";
  return `Lowest at ${clock(start + hour)} with ${rate.toFixed(0)} bpm, in the ${half} half of the night.`;
}

function NightCurve(props: { report: Report; night: NightDetail; start: number }) {
  const { report, night, start } = props;
  const { usual_heart_rate: usual, curve_minutes: minutes } = report;
  const step = minutes / 60;
  const end = start + night.curve.length * step;
  const points = night.curve.map((rate, index) => ({ hour: start + (index + 0.5) * step, rate }));
  const known = points.flatMap(({ hour, rate }) => (rate === null ? [] : [{ hour, rate }]));
  if (known.length === 0) return <p>The strap recorded no heart rate in this night.</p>;
  const band = (usual.status === "ok" ? usual.curve : [])
    .slice(0, points.length)
    .map((edge, index) => ({ ...edge, hour: start + (index + 0.5) * step }));
  const values = [
    ...known.map((point) => point.rate),
    ...band.flatMap((edge) => [edge.low, edge.high]),
  ];
  const low = Math.floor(Math.min(...values) / 5) * 5;
  const high = Math.ceil(Math.max(...values) / 5) * 5;
  const every = end - start > 6 ? 2 : 1;
  return (
    <Plot
      label="Line chart of heart rate during the night, over your usual range"
      height={230}
      x={[start, end]}
      y={[low, high]}
      xTicks={range(Math.ceil(start / every) * every, Math.floor(end / every) * every, every)}
      yTicks={range(low, high, high - low > 25 ? 10 : 5)}
      formatX={clock}
      formatY={String}
      describe={(hour) => {
        const point = nearest(known, hour, (item) => item.hour);
        const edge = nearest(band, hour, (item) => item.hour);
        return (
          point && {
            x: point.hour,
            text: (
              <>
                <b>{clock(point.hour)}</b>
                <br />
                {point.rate.toFixed(0)} bpm
                {edge && (
                  <>
                    <br />
                    Usually {edge.low.toFixed(0)} to {edge.high.toFixed(0)}
                  </>
                )}
              </>
            ),
          }
        );
      }}
    >
      {(x, y) => (
        <>
          {band.length > 1 && (
            <path
              className="usual"
              d={`${linePath(
                [
                  ...band.map((edge): [number, number] => [edge.hour, edge.high]),
                  ...band.toReversed().map((edge): [number, number] => [edge.hour, edge.low]),
                ],
                x,
                y,
              )}Z`}
            />
          )}
          <path
            className="line"
            d={linePath(
              points.map(({ hour, rate }) => [hour, rate]),
              x,
              y,
            )}
          />
        </>
      )}
    </Plot>
  );
}

function AllNights(props: {
  nights: NightDetail[];
  usual: UsualHeartRate;
  current: NightDetail;
  onDate: (date: string) => void;
}) {
  const { nights, usual, current, onDate } = props;
  const known = nights.flatMap(({ date, heart_rate: rate, away }) =>
    rate === null ? [] : [{ date, time: toTime(date), rate, away }],
  );
  const [first, last] = [toTime(nights[0]?.date ?? ""), toTime(nights.at(-1)?.date ?? "")];
  const low = Math.floor(Math.min(...known.map((night) => night.rate)) / 5) * 5;
  const high = Math.ceil(Math.max(...known.map((night) => night.rate)) / 5) * 5;
  return (
    <Plot
      label="Heart rate asleep in every night, over your usual range"
      height={230}
      x={[first, Math.max(last, first + 1)]}
      y={[low, high]}
      xTicks={thin(monthStarts(first, last), 6)}
      yTicks={range(low, high, high - low > 25 ? 10 : 5)}
      formatX={(time) => formatDate(time, "month")}
      formatY={String}
      onSelect={(time) => {
        const night = nearest(known, time, (item) => item.time);
        if (night) onDate(night.date);
      }}
      describe={(time) => {
        const night = nearest(known, time, (item) => item.time);
        return (
          night && {
            x: night.time,
            text: (
              <>
                <b>{formatDate(night.time, "weekdayShort")}</b>
                <br />
                {night.rate.toFixed(0)} bpm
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
          {known.map((night) => (
            <circle
              key={night.date}
              className={`heart ${night.away ? "away" : ""}`}
              cx={x(night.time)}
              cy={y(night.rate)}
              r={2.4}
            />
          ))}
          {current.heart_rate !== null && (
            <circle
              className="chosen"
              cx={x(toTime(current.date))}
              cy={y(current.heart_rate)}
              r={6.5}
            />
          )}
        </>
      )}
    </Plot>
  );
}
