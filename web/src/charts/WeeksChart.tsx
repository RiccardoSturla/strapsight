import { DAY, formatDate, monthStarts, thin, toTime } from "../format";
import type { ActiveWeek } from "../types";
import { DataTable } from "./DataTable";
import { nearest, Plot, range } from "./Plot";

const WEEK = 7 * DAY;

/** Active minutes of each week, over the recommended range. */
export function WeeksChart({ result }: { result: ActiveWeek }) {
  const { recommended: least, recommended_most: most } = result;
  const weeks = result.weeks.map(({ date, value }) => ({ time: toTime(date), minutes: value }));
  const first = (weeks[0]?.time ?? 0) - WEEK / 2;
  const last = (weeks.at(-1)?.time ?? 0) + WEEK / 2;
  const highest = Math.max(most, ...weeks.map((week) => week.minutes ?? 0));
  const step = highest > 900 ? 300 : 150;
  const top = Math.ceil((highest + 1) / step) * step;
  const text = (minutes: number | null) =>
    minutes === null ? "Too few complete days" : `${minutes.toFixed(0)} min`;
  return (
    <figure>
      <figcaption>Active minutes in each week</figcaption>
      <Plot
        label={`Bar chart of the active minutes in each week, over the recommended ${least} to ${most}`}
        height={250}
        x={[first, last]}
        y={[0, top]}
        xTicks={thin(monthStarts(first, last), 5)}
        yTicks={range(0, top, step)}
        formatX={(time) => formatDate(time, "month")}
        formatY={String}
        describe={(time) => {
          const week = nearest(weeks, time, (item) => item.time);
          return (
            week && {
              x: week.time,
              text: (
                <>
                  <b>{text(week.minutes)}</b>
                  <br />7 days to {formatDate(week.time)}
                </>
              ),
            }
          );
        }}
      >
        {(x, y, [left, right]) => {
          const width = Math.min(24, Math.max(2, (x(WEEK) - x(0)) * 0.7));
          return (
            <>
              <rect
                className="usual"
                x={left}
                width={right - left}
                y={y(most)}
                height={y(least) - y(most)}
              />
              {weeks.map(
                ({ time, minutes }) =>
                  minutes !== null && (
                    <rect
                      key={time}
                      className="total"
                      x={x(time) - width / 2}
                      width={width}
                      y={y(minutes)}
                      height={y(0) - y(minutes)}
                      rx={Math.min(3, width / 2)}
                    />
                  ),
              )}
              <line className="mean" x1={left} x2={right} y1={y(least)} y2={y(least)} />
              <text className="strong halo" x={right} y={y(most) - 8} textAnchor="end">
                Recommended {least} to {most}
              </text>
            </>
          );
        }}
      </Plot>
      <DataTable
        head={["7 days to", "Active minutes"]}
        rows={weeks.map(({ time, minutes }) => [formatDate(time), text(minutes)])}
      />
    </figure>
  );
}
