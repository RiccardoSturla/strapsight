import { Fragment, type ReactNode, useMemo, useState } from "react";
import { BirdScale } from "../charts/BirdScale";
import { type FreeDays, toCalendar } from "../charts/nights";
import { WeekendChart } from "../charts/WeekendChart";
import { Wheel } from "../charts/Wheel";
import { between, clock, duration } from "../format";
import type { NotCalculable, Report, Rhythm, SleepDebt, SocialJetLag } from "../types";
import { Arrange } from "./Arrange";
import { BIRDS, Bird } from "./Bird";
import { RhythmChart } from "./HeartPage";
import {
  ChronotypeFacts,
  DebtFacts,
  JetLagFacts,
  RegularityFacts,
  RhythmFacts,
} from "./MetricFacts";
import { MiniBars, MiniLine, MiniShift } from "./Mini";
import { useOrder } from "./order";
import { DebtChart, RegularityChart } from "./SleepCharts";
import { debtFor, TargetChoice } from "./SleepPage";

const PARTS = {
  wheel: "Wheel of nights",
  glance: "At a glance",
  regularity: "How alike your days are",
  weekend: "Your weekend time zone",
  bird: "Your bird",
  balance: "Your sleep balance",
  heart: "Your heart through the day",
  quality: "How complete the data are",
};
type Part = keyof typeof PARTS;
const ALL = Object.keys(PARTS) as Part[];

export function YearPage({ report, free }: { report: Report; free: FreeDays }) {
  const [order, setOrder] = useOrder(ALL);
  const [arranging, setArranging] = useState(false);
  const [chosen, setTarget] = useState<number | null>(null);
  const calendar = useMemo(() => toCalendar(report, free), [report, free]);
  const { regularity, social_jet_lag: jetLag, sleep_debt: debt, rhythm } = report;
  const target = chosen ?? (debt.status === "ok" ? debt.target : 8);

  if (arranging)
    return (
      <Arrange
        order={order}
        names={PARTS}
        onChange={setOrder}
        onReset={() => setOrder(ALL)}
        onDone={() => {
          setArranging(false);
          window.scrollTo(0, 0);
        }}
      />
    );

  const parts: Record<Part, ReactNode> = {
    wheel: (
      <section className="wide">
        <Wheel calendar={calendar} average={report.average_night} />
        <ul className="legend">
          <li className="work">Before a workday</li>
          <li className="free ended">Before a free day</li>
          <li className="away">Away from home</li>
        </ul>
      </section>
    ),
    glance: (
      <section className="wide tiles" aria-label={PARTS.glance}>
        <Tile name="Sleep regularity" part="regularity" result={regularity}>
          {(result) => ({
            value: result.index.value.toFixed(0),
            note: "out of 100",
            picture: <MiniLine values={result.trend.map((point) => point.value)} />,
          })}
        </Tile>
        <Tile name="Free days" part="weekend" result={jetLag}>
          {(result) => ({
            value: duration(result.difference.value),
            note: result.difference.value < 0 ? "earlier" : "later",
            picture: <MiniShift from={result.work_midpoint} to={result.free_midpoint} />,
          })}
        </Tile>
        <Tile name="Your bird" part="bird" result={report.chronotype}>
          {(result) => ({
            value: BIRDS[result.bird].name,
            note: BIRDS[result.bird].place,
            picture: <Bird kind={result.bird} />,
          })}
        </Tile>
        <Tile name="Sleep balance" part="balance" result={debt}>
          {(result) => ({
            value: duration(debtFor(result, target)),
            note: debtFor(result, target) < 0 ? "extra in 14 days" : "short in 14 days",
            picture: (
              <MiniBars
                values={result.daily_sleep.slice(-14).map((point) => point.value)}
                target={target}
              />
            ),
          })}
        </Tile>
      </section>
    ),
    regularity: (
      <Chapter part="regularity" metric="Sleep regularity" result={regularity}>
        {(result) => ({
          value: result.index.value.toFixed(0),
          unit: "out of 100",
          text: `Pick any moment of the day: ${(50 + result.index.value / 2).toFixed(0)} times in 100 you were doing the same as the day before, asleep or awake.`,
          chart: <RegularityChart result={result} />,
          range: `Between ${result.index.low.toFixed(1)} and ${result.index.high.toFixed(1)}.`,
          facts: <RegularityFacts result={result} />,
        })}
      </Chapter>
    ),
    weekend: (
      <Chapter part="weekend" metric="Social jet lag" result={jetLag}>
        {(result) => ({
          value: duration(result.difference.value),
          unit: result.difference.value < 0 ? "earlier" : "later",
          text: flight(result.difference.value),
          chart: (
            <figure>
              <figcaption>The middle of every night</figcaption>
              <WeekendChart result={result} />
            </figure>
          ),
          range: `${between(result.difference.low, result.difference.high, "later", "earlier")}.`,
          facts: <JetLagFacts result={result} />,
        })}
      </Chapter>
    ),
    bird: (
      <Chapter part="bird" metric="Chronotype" result={report.chronotype}>
        {(result) => ({
          value: BIRDS[result.bird].name,
          unit: "",
          text: `${BIRDS[result.bird].habit} On free days the middle of your night is at ${clock(result.midpoint.value)}. ${BIRDS[result.bird].place}, in a study of 53,689 people.`,
          chart: <BirdScale result={result} />,
          range: `Between ${clock(result.midpoint.low)} and ${clock(result.midpoint.high)}.`,
          facts: <ChronotypeFacts result={result} />,
        })}
      </Chapter>
    ),
    balance: (
      <Chapter part="balance" metric="Sleep debt" result={debt}>
        {(result) => ({
          value: duration(debtFor(result, target)),
          unit: debtFor(result, target) < 0 ? "extra" : "short",
          text: balance(result, target),
          chart: (
            <>
              <TargetChoice result={result} target={target} onTarget={setTarget} />
              <DebtChart result={result} target={target} />
            </>
          ),
          facts: <DebtFacts result={result} />,
        })}
      </Chapter>
    ),
    heart: (
      <Chapter part="heart" metric="Daily rhythm" result={rhythm}>
        {(result) => ({
          value: `${result.mean.value.toFixed(0)} bpm`,
          unit: "on average",
          text: extremes(result),
          chart: <RhythmChart rhythm={result} height={250} />,
          range: `The wave rises ${result.amplitude.value.toFixed(0)} bpm above the average, with its top at ${clock(result.peak_hour.value)}, and explains ${(result.explained * 100).toFixed(0)}% of the real curve.`,
          facts: <RhythmFacts result={result} />,
        })}
      </Chapter>
    ),
    quality: <Quality report={report} />,
  };

  return (
    <div className="wrap year">
      <div className="opening">
        <h1>{headline(jetLag)}</h1>
        <p className="soft">Each ray is one night. Slide around the wheel.</p>
      </div>
      <div className="parts">
        {order.map((part) => (
          <Fragment key={part}>{parts[part]}</Fragment>
        ))}
      </div>
      <button type="button" className="plain" onClick={() => setArranging(true)}>
        Arrange this page
      </button>
    </div>
  );
}

/** What the difference between free days and workdays allows to say, given its range. */
function headline(result: SocialJetLag | NotCalculable): string {
  if (result.status !== "ok") return "Every night, in one picture";
  if (result.difference.low > 0) return "Your nights move later on free days";
  if (result.difference.high < 0) return "Your nights move earlier on free days";
  return "No clear change between workdays and free days";
}

const FLIGHTS: Record<number, string> = {
  1: "from Berlin to London",
  2: "from Berlin to the Azores",
  3: "from New York to Los Angeles",
  [-1]: "from London to Berlin",
  [-2]: "from the Azores to Berlin",
  [-3]: "from Los Angeles to New York",
};

/** Sleeping later is like travelling west, sleeping earlier like travelling east. */
function flight(hours: number): string {
  const zones = Math.round(hours);
  if (zones === 0) return "On free days your sleep moves by less than one time zone.";
  const count = Math.abs(zones) === 1 ? "one time zone" : `${Math.abs(zones)} time zones`;
  const example = FLIGHTS[zones] ? `, as ${FLIGHTS[zones]}` : "";
  return `On free days you sleep as if you had flown ${count} ${zones > 0 ? "west" : "east"}${example}.`;
}

function balance(result: SleepDebt, target: number): string {
  const nights = Math.abs(debtFor(result, target)) / target;
  const amount =
    nights < 0.1
      ? "Over the last 14 days you are close to your target."
      : `Over the last 14 days that is ${nights.toFixed(1)} nights of sleep ${debtFor(result, target) < 0 ? "more" : "less"} than your target.`;
  return `${amount} You slept ${duration(result.mean_sleep)} a day, naps included.`;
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

interface TileText {
  value: string;
  note: string;
  picture: ReactNode;
}

/** A number with a small picture, that leads to its chapter. */
function Tile<T extends { status: "ok" }>(props: {
  name: string;
  part: Part;
  result: T | NotCalculable;
  children: (result: T) => TileText;
}) {
  const { name, part, result, children } = props;
  const shown = result.status === "ok" ? children(result as T) : null;
  return (
    <button
      type="button"
      className="card"
      onClick={() => document.getElementById(part)?.scrollIntoView({ block: "start" })}
    >
      <span className="soft">{name}</span>
      <strong>{shown?.value ?? "No result"}</strong>
      <span className="soft">{shown?.note ?? "Not enough data"}</span>
      {shown?.picture}
    </button>
  );
}

interface ChapterText {
  value: string;
  unit: string;
  text: string;
  chart: ReactNode;
  range?: string;
  facts: ReactNode;
}

/** One metric in plain words, with its method one tap away. */
function Chapter<T extends { status: "ok" }>(props: {
  part: Part;
  metric: string;
  result: T | NotCalculable;
  children: (result: T) => ChapterText;
}) {
  const { part, metric, result, children } = props;
  const shown = result.status === "ok" ? children(result as T) : null;
  return (
    <section className="card chapter" id={part}>
      <h2>{PARTS[part]}</h2>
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

function Quality({ report }: { report: Report }) {
  const { days } = report.quality;
  const reasons = new Map<string, number>();
  for (const { problem } of days)
    if (problem) reasons.set(problem, (reasons.get(problem) ?? 0) + 1);
  const complete = days.filter((day) => !day.problem).length;
  return (
    <section className="card chapter" id="quality-summary">
      <h2>
        {complete} of {days.length} days are complete
      </h2>
      <div className="share" aria-hidden="true">
        <i style={{ flexGrow: complete }} />
        {days.length > complete && <i style={{ flexGrow: days.length - complete }} />}
      </div>
      {reasons.size > 0 && (
        <ul className="soft">
          {[...reasons].map(([reason, count]) => (
            <li key={reason}>
              {count} {count === 1 ? "day" : "days"}: {reason}
            </li>
          ))}
        </ul>
      )}
      <p>
        <a href="#quality">Trips and incomplete days</a>
      </p>
    </section>
  );
}
