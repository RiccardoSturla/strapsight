import { useState } from "react";
import { DataTable } from "../charts/DataTable";
import { linePath, nearest, Plot, range } from "../charts/Plot";
import { clock } from "../format";
import type { Interval, Report, Rhythm } from "../types";
import { Facts, Missing } from "./Explain";

export function HeartPage({ report }: { report: Report }) {
  const [workouts, setWorkouts] = useState(false);
  const rhythm = workouts ? report.rhythm_with_workouts : report.rhythm;
  return (
    <>
      <div className="wrap lead">
        <h1>Your average day, in heartbeats</h1>
        <fieldset className="choices" aria-label="Workouts">
          {[false, true].map((choice) => (
            <button
              key={String(choice)}
              type="button"
              aria-pressed={workouts === choice}
              onClick={() => setWorkouts(choice)}
            >
              {choice ? "With workouts" : "Without workouts"}
            </button>
          ))}
        </fieldset>
      </div>
      {rhythm.status === "ok" ? (
        <RhythmResult rhythm={rhythm} />
      ) : (
        <div className="wrap waiting">
          <Missing reason={rhythm.reason} />
        </div>
      )}
    </>
  );
}

const beats = (value: number) => `${value.toFixed(0)} bpm`;
const betweenBeats = ({ low, high }: Interval) =>
  `Between ${low.toFixed(1)} and ${high.toFixed(1)}`;

function RhythmResult({ rhythm }: { rhythm: Rhythm }) {
  const { curve, mean, amplitude, peak_hour: peak } = rhythm;
  const values = curve.flatMap((point) => [point.fitted, point.observed ?? point.fitted]);
  const low = Math.floor(Math.min(...values) / 10) * 10;
  const high = Math.ceil(Math.max(...values) / 10) * 10;
  return (
    <>
      <div className="band">
        <figure className="wrap padded">
          <ul className="legend">
            <li className="measured">Measured, average of {rhythm.days} days</li>
            <li className="fitted">Fitted 24-hour wave</li>
          </ul>
          <Plot
            label="Line chart of heart rate over the average day, with the fitted wave"
            height={360}
            x={[0, 24]}
            y={[low, high]}
            xTicks={range(0, 24, 6)}
            yTicks={range(low, high, 10)}
            formatX={(hour) => (hour === 24 ? "24:00" : clock(hour))}
            formatY={String}
            describe={(hour) => {
              const point = nearest(curve, hour, (item) => item.hour);
              if (!point) return null;
              return {
                x: point.hour,
                text: (
                  <>
                    <b>{clock(point.hour)}</b>
                    <br />
                    Measured {point.observed === null ? "nothing" : beats(point.observed)}
                    <br />
                    Wave {beats(point.fitted)}
                  </>
                ),
              };
            }}
          >
            {(x, y) => (
              <>
                <path
                  className="line wave"
                  d={linePath(
                    curve.map((point) => [point.hour, point.fitted]),
                    x,
                    y,
                  )}
                />
                <path
                  className="line pulse"
                  d={linePath(
                    curve.map((point) => [point.hour, point.observed]),
                    x,
                    y,
                  )}
                />
              </>
            )}
          </Plot>
          <DataTable
            head={["Time", "Measured", "Wave"]}
            rows={curve.map((point) => [
              clock(point.hour),
              point.observed === null ? "Nothing" : `${point.observed.toFixed(1)} bpm`,
              `${point.fitted.toFixed(1)} bpm`,
            ])}
          />
        </figure>
      </div>
      <div className="wrap">
        <dl className="numbers">
          <div>
            <dt>Average level</dt>
            <dd>{beats(mean.value)}</dd>
            <dd className="range">{betweenBeats(mean)}</dd>
          </div>
          <div>
            <dt>Rise above the average</dt>
            <dd>{beats(amplitude.value)}</dd>
            <dd className="range">{betweenBeats(amplitude)}</dd>
          </div>
          <div>
            <dt>Top of the wave</dt>
            <dd>{clock(peak.value)}</dd>
            <dd className="range">
              Between {clock(peak.low)} and {clock(peak.high)}
            </dd>
          </div>
          <div>
            <dt>Explained by the wave</dt>
            <dd>{(rhythm.explained * 100).toFixed(0)}%</dd>
            <dd className="range">Of the ups and downs of the average day</dd>
          </div>
        </dl>
        <div className="prose">
          <p>
            The wave is a simple summary of the day. Where the two lines part, your heart rate does
            something the wave cannot follow. Its top is the middle of the higher part of the day,
            not the moment when your heart beats fastest.
          </p>
          <Facts
            limits="Meals, movement and sleep all shape this curve, so it does not measure your body clock."
            source="Cornelissen, 2014"
          />
        </div>
      </div>
    </>
  );
}
