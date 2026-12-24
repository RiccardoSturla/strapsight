import { DAY, duration, formatDate, monthStarts, thin } from "../format";
import { nearest, Plot, range } from "./Plot";

const WEEK = 7 * DAY;
const NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const weekday = (time: number) => (new Date(time).getUTCDay() + 6) % 7;

interface Props {
  /** One item per workout: its date, and its length in minutes. */
  workouts: { time: number; minutes: number }[];
  /** First and last date of the recording. */
  period: [number, number];
}

/** A column for each week and a row for each day. The size of a dot is the length. */
export function TrainingCalendar({ workouts, period }: Props) {
  const monday = (time: number) => time - weekday(time) * DAY;
  const [first, last] = [monday(period[0]), monday(period[1])];
  const weeks = range(first, last, WEEK);
  const longest = Math.max(...workouts.map((workout) => workout.minutes));
  return (
    <Plot
      label="Calendar of the workouts, with a column for each week"
      height={230}
      x={[first - WEEK / 2, last + WEEK / 2]}
      y={[6.6, -0.6]}
      xTicks={thin(monthStarts(first, last), 6)}
      yTicks={range(0, 6, 1)}
      formatX={(time) => formatDate(time, "month")}
      formatY={(day) => NAMES[day] ?? ""}
      describe={(time) => {
        const week = nearest(weeks, time, (start) => start) ?? first;
        const found = workouts.filter((workout) => monday(workout.time) === week);
        const total = found.reduce((sum, workout) => sum + workout.minutes, 0);
        return {
          x: week,
          text: (
            <>
              <b>
                {found.length} {found.length === 1 ? "workout" : "workouts"}
              </b>
              <br />
              {found.length > 0 && (
                <>
                  {duration(total / 60)}
                  <br />
                </>
              )}
              Week of {formatDate(week, "dayMonth")}
            </>
          ),
        };
      }}
    >
      {(x, y) => {
        const most = Math.min(9, Math.max(3.2, (x(WEEK) - x(0)) * 0.62));
        return workouts.map(({ time, minutes }, index) => (
          <circle
            key={index}
            className="work dot"
            cx={x(monday(time))}
            cy={y(weekday(time))}
            r={Math.max(1.6, most * Math.sqrt(minutes / longest))}
          />
        ));
      }}
    </Plot>
  );
}
