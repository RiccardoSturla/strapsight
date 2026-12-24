import { useState } from "react";
import { DotChart } from "../charts/DotChart";
import { linePath, nearest, Plot, range } from "../charts/Plot";
import { TrainingCalendar } from "../charts/TrainingCalendar";
import { clock, duration, toTime } from "../format";
import { sportName } from "../sports";
import type { Report, UsualWorkout, Workout, WorkoutLog } from "../types";
import { Facts, Missing } from "./Explain";
import { Fact } from "./Fact";
import { Picker } from "./Picker";

export function WorkoutsPage({ report }: { report: Report }) {
  const log = report.workouts;
  if (log.status !== "ok")
    return (
      <div className="wrap waiting">
        <h1>Workouts</h1>
        <Missing reason={log.reason} />
      </div>
    );
  const { days } = report.quality;
  return <Log log={log} period={[toTime(days[0]?.date ?? ""), toTime(days.at(-1)?.date ?? "")]} />;
}

const dateOf = (workout: Workout) => workout.start.slice(0, 10);

function Log({ log, period }: { log: WorkoutLog; period: [number, number] }) {
  const { workouts, usual } = log;
  const [index, setIndex] = useState(workouts.length - 1);
  const workout = workouts[index];
  if (!workout) return null;
  const sport = sportName(workout.type);
  const compared = workout.minutes >= log.compared_from;
  const same = compared ? usual.find((other) => other.type === workout.type) : undefined;
  const start = (Date.parse(`${workout.start}Z`) - toTime(dateOf(workout))) / 3_600_000;
  // Positions among all the workouts, of those that the range is made of
  const group = workouts.flatMap((other, position) =>
    other.type === workout.type && other.minutes >= log.compared_from ? [position] : [],
  );
  return (
    <div className="wrap year">
      <Picker
        dates={workouts.map(dateOf)}
        index={index}
        name="workout"
        label="Workout, by date"
        onIndex={setIndex}
      />
      <div className="opening">
        <h1>{headline(workout, same)}</h1>
        <p className="soft">
          {clock(start)} to {clock(start + workout.minutes / 60)}, {sport.toLowerCase()}
        </p>
      </div>
      <dl className="facts">
        <Fact name="Length">{duration(workout.minutes / 60)}</Fact>
        <Fact name="Average">{bpm(workout.heart_rate)}</Fact>
        <Fact name="Highest">{bpm(workout.peak)}</Fact>
      </dl>
      <div className="parts">
        <section className="card chapter">
          <h2>Heart rate, minute by minute</h2>
          <Curve workout={workout} log={log} />
          <p>{fall(workout.fall)}</p>
          <p className="soft">
            The band is the workout. How fast it falls depends on how you finish, so it is not a
            score.
          </p>
        </section>
        <section className="card chapter">
          <h2>All your workouts: {sport.toLowerCase()}</h2>
          {same ? (
            <>
              <p>
                In 8 of 10 the average is between {same.low.toFixed(0)} and {same.high.toFixed(0)}{" "}
                bpm. They usually last {duration(same.minutes / 60)}.
              </p>
              <DotChart
                label={`Average heart rate in every workout, ${sport.toLowerCase()}, over the usual range`}
                points={group.map((position) => {
                  const other = workouts[position] as Workout;
                  return { time: toTime(dateOf(other)), value: other.heart_rate };
                })}
                usual={same}
                current={group.indexOf(index)}
                onSelect={(position) => setIndex(group[position] ?? index)}
              />
              <p className="soft">Select a point to open that workout.</p>
            </>
          ) : compared ? (
            <p>
              A usual range needs 10 workouts of the same type with heart rate, and there are{" "}
              {group.length}.
            </p>
          ) : (
            <p>Workouts shorter than {log.compared_from} minutes are not compared.</p>
          )}
        </section>
        <section className="card chapter wide">
          <h2>When you train</h2>
          <p>{habit(log)}</p>
          <TrainingCalendar
            workouts={workouts.map((other) => ({
              time: toTime(dateOf(other)),
              minutes: other.minutes,
            }))}
            period={period}
          />
          <p className="soft">Bigger dots are longer workouts.</p>
          <table className="types" aria-label="Workouts by sport">
            <thead>
              <tr>
                <th scope="col">Sport</th>
                <th scope="col">Workouts</th>
                <th scope="col">Total</th>
              </tr>
            </thead>
            <tbody>
              {log.types.map((type) => (
                <tr key={type.type}>
                  <th scope="row">{sportName(type.type)}</th>
                  <td>{type.workouts}</td>
                  <td>{duration(type.hours)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="soft">
            The export has a number for each sport. The names come from the documentation of Zepp
            and from other programs, and a number that they do not have is shown as it is.
          </p>
        </section>
      </div>
      <details className="prose">
        <summary>Workouts: method and limits</summary>
        <Facts
          basis={`${workouts.length} workouts as you recorded them, trips included. Each one is compared only with your own workouts of the same type.`}
          limits="The sport you really did, if you chose another one on the strap. How hard it was for your muscles. A wrist sensor can be wrong when the arm moves a lot, and it sees changes late."
          source="Percentiles of your own workouts. On the fall after the end: Cole et al., 1999, and Bretonneau et al., 2024, on wrist sensors"
        />
      </details>
    </div>
  );
}

function habit({ habit: result }: WorkoutLog): string {
  if (result.status !== "ok") return "A longer recording is needed to count the weeks.";
  const { weeks, weeks_with: active, usual, longest_run: run } = result;
  const usually = `${usual} ${usual === 1 ? "workout" : "workouts"} in a usual week`;
  return `At least one workout in ${active} of ${weeks} weeks, and ${usually}. Your longest run is ${run} ${run === 1 ? "week" : "weeks in a row"}.`;
}

const bpm = (rate: number | null) => (rate === null ? "None" : `${rate.toFixed(0)} bpm`);

function headline({ heart_rate: rate }: Workout, usual: UsualWorkout | undefined): string {
  if (rate === null) return "A workout without enough heart rate";
  if (!usual) return "Your heart during the workout";
  if (rate > usual.high) return "Your heart worked harder than usual";
  if (rate < usual.low) return "Your heart worked less than usual";
  return "A usual workout for your heart";
}

function fall(beats: number | null): string {
  if (beats === null) return "The minutes after the end have no heart rate.";
  const amount = Math.round(Math.abs(beats));
  if (amount === 0) return "Two minutes after the end it was the same.";
  return `Two minutes after the end it was ${amount} bpm ${beats > 0 ? "lower" : "higher"}.`;
}

function Curve({ workout, log }: { workout: Workout; log: WorkoutLog }) {
  const points = workout.curve.map((rate, position) => ({ minute: position - log.lead, rate }));
  const known = points.flatMap(({ minute, rate }) => (rate === null ? [] : [{ minute, rate }]));
  if (known.length === 0) return <p>The strap recorded no heart rate in this workout.</p>;
  const end = workout.curve.length - log.lead - log.trail;
  const low = Math.floor(Math.min(...known.map((point) => point.rate)) / 20) * 20;
  const high = Math.ceil(Math.max(...known.map((point) => point.rate)) / 20) * 20;
  const step = [5, 10, 15, 30, 60, 120].find((size) => end / size <= 5) ?? 240;
  return (
    <Plot
      label="Line chart of heart rate from 5 minutes before the workout to 10 after it"
      height={250}
      x={[-log.lead, end + log.trail]}
      y={[low, Math.max(high, low + 20)]}
      xTicks={range(0, Math.floor(end / step) * step, step)}
      yTicks={range(low, Math.max(high, low + 20), high - low > 100 ? 40 : 20).filter(
        (tick) => tick <= high,
      )}
      formatX={String}
      formatY={String}
      describe={(minute) => {
        const point = nearest(known, minute, (item) => item.minute);
        return (
          point && {
            x: point.minute,
            text: (
              <>
                <b>{point.rate} bpm</b>
                <br />
                {moment(point.minute, end)}
              </>
            ),
          }
        );
      }}
    >
      {(x, y) => (
        <>
          <rect
            className="usual"
            x={x(0)}
            width={x(end) - x(0)}
            y={y(Math.max(high, low + 20))}
            height={y(low) - y(Math.max(high, low + 20))}
          />
          <path
            className="line"
            d={linePath(
              points.map(({ minute, rate }) => [minute, rate]),
              x,
              y,
            )}
          />
        </>
      )}
    </Plot>
  );
}

function moment(minute: number, end: number): string {
  if (minute < 0) return `${-minute} min before the start`;
  if (minute >= end) return `${minute - end + 1} min after the end`;
  return `Minute ${minute + 1}`;
}
