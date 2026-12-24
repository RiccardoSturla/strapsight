import type { ReactNode } from "react";
import { clock } from "../format";
import type { NotCalculable, Rhythm } from "../types";
import { RhythmChart } from "./HeartPage";
import { RhythmFacts } from "./MetricFacts";

interface Text {
  value: string;
  unit?: string;
  text: string;
  chart: ReactNode;
  range?: string;
  facts: ReactNode;
}

/** One metric in plain words, with its method one tap away. */
export function Chapter<T extends { status: "ok" }>(props: {
  id: string;
  title: string;
  metric: string;
  result: T | NotCalculable;
  children: (result: T) => Text;
}) {
  const { id, title, metric, result, children } = props;
  const shown = result.status === "ok" ? children(result as T) : null;
  return (
    <section className="card chapter" id={id}>
      <h2>{title}</h2>
      {shown ? (
        <>
          <p className="headline">
            {shown.value} {shown.unit && <span>{shown.unit}</span>}
          </p>
          <p>{shown.text}</p>
          {shown.chart}
          <details className="prose">
            <summary>{metric}: range and method</summary>
            {shown.range && <p>{shown.range}</p>}
            {shown.facts}
          </details>
        </>
      ) : (
        <p>Not enough data for this result. Found {(result as NotCalculable).reason}.</p>
      )}
    </section>
  );
}

export function HeartChapter({ rhythm }: { rhythm: Rhythm | NotCalculable }) {
  return (
    <Chapter
      id="heart-chapter"
      title="Your heart through the day"
      metric="Daily rhythm"
      result={rhythm}
    >
      {(result) => ({
        value: `${result.mean.value.toFixed(0)} bpm`,
        unit: "on average",
        text: extremes(result),
        chart: (
          <>
            <RhythmChart rhythm={result} height={250} />
            <p>
              <a href="#heart">With workouts, and in detail</a>
            </p>
          </>
        ),
        range: `The wave rises ${result.amplitude.value.toFixed(0)} bpm above the average, with its top at ${clock(result.peak_hour.value)}, and explains ${(result.explained * 100).toFixed(0)}% of the real curve.`,
        facts: <RhythmFacts result={result} />,
      })}
    </Chapter>
  );
}

function extremes({ curve }: Rhythm): string {
  const known = curve.flatMap(({ hour, observed }) =>
    observed === null ? [] : [{ hour, observed }],
  );
  if (known.length === 0) return "";
  const low = known.reduce((a, b) => (b.observed < a.observed ? b : a));
  const high = known.reduce((a, b) => (b.observed > a.observed ? b : a));
  return `On your average day it is lowest around ${clock(low.hour)} and highest around ${clock(high.hour)}.`;
}
