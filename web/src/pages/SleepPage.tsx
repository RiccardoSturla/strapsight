import { type ReactNode, useMemo, useState } from "react";
import { Actogram, type Reading } from "../charts/Actogram";
import { type FreeDays, toCalendar } from "../charts/nights";
import { between, clock, duration, formatDate, signed } from "../format";
import type { NotCalculable, Regularity, Report, SleepDebt, SocialJetLag } from "../types";
import { DebtChart, MidpointCharts, RegularityChart } from "./SleepCharts";

type Metric = "regularity" | "social_jet_lag" | "sleep_debt";

/** How each metric reads the chart of the nights. */
const READINGS: Record<Metric, Reading> = {
  regularity: "all",
  social_jet_lag: "midpoints",
  sleep_debt: "recent",
};

interface Card {
  name: string;
  value: string;
  range: string;
}

export function SleepPage({ report, free }: { report: Report; free: FreeDays }) {
  const [metric, setMetric] = useState<Metric>("regularity");
  const [target, setTarget] = useState<number | null>(null);
  const calendar = useMemo(() => toCalendar(report, free), [report, free]);
  const { regularity, social_jet_lag: jetLag, sleep_debt: debt } = report;
  const shownTarget = target ?? (debt.status === "ok" ? debt.target : 8);

  const cards: Record<Metric, Card> = {
    regularity: card("Sleep regularity", regularity, ({ index }) => ({
      value: `${index.value.toFixed(0)} out of 100`,
      range: `Between ${Math.floor(index.low)} and ${Math.ceil(index.high)}`,
    })),
    social_jet_lag: card("Social jet lag", jetLag, ({ difference }) => ({
      value: signed(difference.value, "later", "earlier"),
      range: between(difference.low, difference.high, "later", "earlier"),
    })),
    sleep_debt: card("Sleep debt", debt, (result) => ({
      value: signed(debtFor(result, shownTarget), "short", "extra"),
      range: `Last 14 days, target ${duration(shownTarget)}`,
    })),
  };

  return (
    <>
      <div className="wrap lead">
        <h1>
          Every night from {formatDate(calendar.first, "long")} to{" "}
          {formatDate(calendar.last, "long")}
        </h1>
        <Legend shapes={metric === "social_jet_lag"} />
      </div>
      <div className="sleep">
        <div className="band">
          <Actogram
            calendar={calendar}
            reading={READINGS[metric]}
            jetLag={jetLag.status === "ok" ? jetLag : null}
          />
        </div>
        <div className="wrap">
          <div className="metrics" role="tablist" aria-label="Metrics">
            {(Object.keys(cards) as Metric[]).map((key) => (
              <button
                key={key}
                type="button"
                role="tab"
                id={`tab-${key}`}
                aria-controls="metric"
                aria-selected={key === metric}
                onClick={() => setMetric(key)}
              >
                <span className="name">{cards[key].name}</span>
                <span className="value">{cards[key].value}</span>
                <span className="range">{cards[key].range}</span>
              </button>
            ))}
          </div>
        </div>
        <section
          className="wrap detail"
          id="metric"
          role="tabpanel"
          aria-labelledby={`tab-${metric}`}
        >
          {metric === "regularity" &&
            explain(regularity, (result) => <RegularityDetail {...{ result }} />)}
          {metric === "social_jet_lag" &&
            explain(jetLag, (result) => <JetLagDetail {...{ result }} />)}
          {metric === "sleep_debt" &&
            explain(debt, (result) => (
              <DebtDetail result={result} target={shownTarget} onTarget={setTarget} />
            ))}
        </section>
      </div>
    </>
  );
}

function card<T extends { status: "ok" }>(
  name: string,
  result: T | NotCalculable,
  write: (result: T) => Omit<Card, "name">,
): Card {
  if (result.status === "not_calculable")
    return { name, value: "Not calculable", range: "Not enough data" };
  return { name, ...write(result) };
}

function explain<T extends { status: "ok" }>(
  result: T | NotCalculable,
  show: (result: T) => ReactNode,
): ReactNode {
  return result.status === "ok" ? show(result) : <Missing reason={result.reason} />;
}

export function Missing({ reason }: { reason: string }) {
  return (
    <div className="prose">
      <h2>Not enough data for this result</h2>
      <p>Found {reason}.</p>
      <p>
        A longer period, or wearing the strap more often, can help. Showing a number now would be a
        guess.
      </p>
    </div>
  );
}

function Legend({ shapes }: { shapes: boolean }) {
  return (
    <ul className="legend">
      <li className={shapes ? "work circle" : "work"}>Before a workday</li>
      <li className={shapes ? "free diamond" : "free"}>Before a free day</li>
      <li className="away">Away from home</li>
    </ul>
  );
}

/** What a metric rests on, what it cannot tell, and where it comes from. */
export function Facts({
  basis,
  limits,
  source,
}: {
  basis?: string;
  limits: string;
  source: string;
}) {
  return (
    <dl>
      {basis && (
        <div>
          <dt>What it is based on</dt>
          <dd>{basis}</dd>
        </div>
      )}
      <div>
        <dt>What it cannot tell</dt>
        <dd>{limits}</dd>
      </div>
      <div>
        <dt>Source</dt>
        <dd>{source}</dd>
      </div>
    </dl>
  );
}

function RegularityDetail({ result }: { result: Regularity }) {
  return (
    <>
      <div className="prose">
        <h2>How alike are your days?</h2>
        <p>
          Pick any minute of the day. This is how often you are in the same state, asleep or awake,
          at that minute one day later. 100 means identical days, 0 means no pattern at all.
        </p>
        <Facts
          basis={`${result.day_pairs} pairs of consecutive days, trips left out.`}
          limits="Hours when the strap is off count as unknown, never as awake. The score describes your schedule, not your health."
          source="Phillips et al., 2017"
        />
      </div>
      <RegularityChart result={result} />
    </>
  );
}

function JetLagDetail({ result }: { result: SocialJetLag }) {
  const free = result.nights.filter((night) => night.free).length;
  return (
    <>
      <div className="prose">
        <h2>How much later do you sleep on free days?</h2>
        <p>
          The middle of your night falls at {clock(result.work_midpoint)} before a workday and at{" "}
          {clock(result.free_midpoint)} before a free day.
        </p>
        <Facts
          basis={`${free} nights before free days and ${result.nights.length - free} before workdays, trips left out.`}
          limits="The strap does not know if an alarm clock woke you. Part of the difference can be catching up on sleep. With rotating shifts the result means little."
          source="Wittmann et al., 2006; Roenneberg et al., 2019"
        />
      </div>
      <MidpointCharts result={result} />
    </>
  );
}

const debtFor = (result: SleepDebt, target: number) =>
  result.by_target.find((other) => other.target === target)?.value ?? result.value;

function DebtDetail(props: {
  result: SleepDebt;
  target: number;
  onTarget: (target: number) => void;
}) {
  const { result, target, onTarget } = props;
  const targets = new Set([...result.by_target.map((other) => other.target), result.target]);
  return (
    <>
      <div className="prose">
        <h2>Did you reach your target lately?</h2>
        <p>
          You slept {duration(result.mean_sleep)} a day on average, naps included. Naps make up{" "}
          {duration(result.nap_hours)} of the total. They are shown apart because the strap can
          record naps that never happened.
        </p>
        <fieldset className="choices">
          <legend>The result depends mostly on the target you choose:</legend>
          {[...targets]
            .sort((a, b) => a - b)
            .map((option) => (
              <button
                key={option}
                type="button"
                aria-pressed={option === target}
                onClick={() => onTarget(option)}
              >
                {duration(option)}
              </button>
            ))}
        </fieldset>
        <Facts
          basis={`${result.valid_days} of the last 14 days have a recorded night. Missing nights are left out, not counted as zero.`}
          limits="How much sleep you need. This is a simple sum, not a validated measure."
          source="No original paper defines this sum. The 14 days follow Van Dongen et al., 2003"
        />
      </div>
      <DebtChart result={result} target={target} />
    </>
  );
}
