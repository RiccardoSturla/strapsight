import { DataTable } from "../charts/DataTable";
import { linePath, nearest, Plot, range } from "../charts/Plot";
import { clock, DAY, duration, formatDate, monthStarts, thin, toTime } from "../format";
import type { Regularity, SleepDebt, SocialJetLag } from "../types";

const DEBT_DAYS = 14;
const BIN = 0.25;

export function RegularityChart({ result }: { result: Regularity }) {
  const points = result.trend.map((point): [number, number | null] => [
    toTime(point.date),
    point.value,
  ]);
  const known = points.filter((point): point is [number, number] => point[1] !== null);
  const [first, last] = [points[0]?.[0] ?? 0, points.at(-1)?.[0] ?? 0];
  if (known.length < 2) return <p className="soft">The trend needs at least 28 days.</p>;

  const lowest = Math.floor(Math.min(...known.map((point) => point[1])) / 10) * 10 - 10;
  return (
    <figure>
      <figcaption>Regularity over the previous 28 days</figcaption>
      <Plot
        label="Line chart of sleep regularity over time"
        x={[first, last]}
        y={[lowest, 100]}
        xTicks={thin(monthStarts(first, last), 6)}
        yTicks={thin(range(lowest, 100, 10), 7)}
        formatX={(time) => formatDate(time, "month")}
        formatY={String}
        describe={(time) => {
          const point = nearest(known, time, (item) => item[0]);
          if (!point) return null;
          return {
            x: point[0],
            text: (
              <>
                <b>{point[1].toFixed(0)}</b>
                <br />
                28 days to {formatDate(point[0])}
              </>
            ),
          };
        }}
      >
        {(x, y) => <path className="line total" d={linePath(points, x, y)} />}
      </Plot>
      <DataTable
        head={["28 days to", "Regularity"]}
        rows={known
          .filter((_, index) => index % 7 === 0)
          .map(([time, value]) => [formatDate(time), value.toFixed(1)])}
      />
    </figure>
  );
}

export function MidpointCharts({ result }: { result: SocialJetLag }) {
  const hours = result.nights.map((night) => night.midpoint);
  const from = Math.floor(Math.min(...hours) * 2) / 2;
  const to = Math.max(from + 2, Math.ceil(Math.max(...hours) * 2) / 2);
  const bins = range(from, to - BIN, BIN);
  const groups = [
    { kind: "work", title: "Before workdays", mean: result.work_midpoint, free: false },
    { kind: "free", title: "Before free days", mean: result.free_midpoint, free: true },
  ].map((group) => {
    const nights = result.nights.filter((night) => night.free === group.free);
    const shares = bins.map(
      (bin) =>
        (nights.filter((night) => night.midpoint >= bin && night.midpoint < bin + BIN).length /
          nights.length) *
        100,
    );
    return { ...group, shares };
  });
  const top = Math.ceil(Math.max(...groups.flatMap((group) => group.shares)) / 10) * 10;

  return (
    <figure>
      <figcaption>When the middle of the night falls</figcaption>
      {groups.map(({ kind, title, mean, shares }) => (
        <div key={kind}>
          <p className="subtitle">
            {title}, on average {clock(mean)}
          </p>
          <Plot
            label={`Distribution of the middle of the night, ${title.toLowerCase()}`}
            height={150}
            x={[from, to]}
            y={[0, top]}
            xTicks={thin(range(Math.ceil(from), Math.floor(to), 1), 7)}
            yTicks={[0, top / 2, top]}
            formatX={clock}
            formatY={(value) => `${value}%`}
            describe={(hour) => {
              const index = Math.min(bins.length - 1, Math.max(0, Math.floor((hour - from) / BIN)));
              const bin = bins[index] ?? from;
              return {
                x: bin + BIN / 2,
                text: (
                  <>
                    <b>{shares[index]?.toFixed(0)}% of these nights</b>
                    <br />
                    {clock(bin)} to {clock(bin + BIN)}
                  </>
                ),
              };
            }}
          >
            {(x, y) => (
              <>
                {bins.map((bin, index) => {
                  const share = shares[index] ?? 0;
                  const width = Math.min(24, x(bin + BIN) - x(bin) - 2);
                  return (
                    share > 0 && (
                      <rect
                        key={bin}
                        className={kind}
                        x={x(bin + BIN / 2) - width / 2}
                        width={width}
                        y={y(share)}
                        height={y(0) - y(share)}
                        rx={Math.min(3, (y(0) - y(share)) / 2)}
                      />
                    )
                  );
                })}
                <line className="mean" x1={x(mean)} x2={x(mean)} y1={y(top)} y2={y(0)} />
              </>
            )}
          </Plot>
        </div>
      ))}
      <DataTable
        head={["Woke up on", "Middle of the night", "Day"]}
        rows={result.nights.map((night) => [
          formatDate(toTime(night.date)),
          clock(night.midpoint),
          night.free ? "Free" : "Work",
        ])}
      />
    </figure>
  );
}

export function DebtChart({ result, target }: { result: SleepDebt; target: number }) {
  const days = result.daily_sleep.slice(-DEBT_DAYS).map((point) => ({
    time: toTime(point.date),
    hours: point.value,
  }));
  const top = Math.max(12, Math.ceil(Math.max(...days.map((day) => day.hours ?? 0)) / 4) * 4);
  return (
    <figure>
      <figcaption>Hours asleep per day, naps included</figcaption>
      <Plot
        label="Bar chart of the hours asleep on each of the last 14 days"
        height={280}
        x={[(days[0]?.time ?? 0) - DAY / 2, (days.at(-1)?.time ?? 0) + DAY / 2]}
        y={[0, top]}
        xTicks={thin(
          days.map((day) => day.time),
          5,
        )}
        yTicks={range(0, top, 4)}
        formatX={(time) => formatDate(time, "dayMonth")}
        formatY={(hours) => `${hours} h`}
        describe={(time) => {
          const day = nearest(days, time, (item) => item.time);
          if (!day) return null;
          return {
            x: day.time,
            text: (
              <>
                <b>{day.hours === null ? "No night recorded" : duration(day.hours)}</b>
                <br />
                {formatDate(day.time, "weekday")}
              </>
            ),
          };
        }}
      >
        {(x, y, [left, right]) => {
          const width = Math.min(24, (x(DAY) - x(0)) * 0.62);
          return (
            <>
              {days.map(
                ({ time, hours }) =>
                  hours !== null && (
                    <rect
                      key={time}
                      className="total"
                      x={x(time) - width / 2}
                      width={width}
                      y={y(hours)}
                      height={y(0) - y(hours)}
                      rx={3}
                    />
                  ),
              )}
              <line className="mean" x1={left} x2={right} y1={y(target)} y2={y(target)} />
              <text className="strong halo" x={right} y={y(target) - 8} textAnchor="end">
                Target {duration(target)}
              </text>
            </>
          );
        }}
      </Plot>
      <DataTable
        head={["Day", "Asleep"]}
        rows={days.map(({ time, hours }) => [
          formatDate(time),
          hours === null ? "No night recorded" : duration(hours),
        ])}
      />
    </figure>
  );
}
