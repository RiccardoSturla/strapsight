import { type CSSProperties, type ReactNode, useRef } from "react";
import { clock, duration, formatDate, toTime } from "../format";
import type { Report } from "../types";
import { BIRDS, Bird } from "./Bird";

interface Card {
  key: string;
  color: string;
  before: string;
  value: string;
  after: string;
  picture: ReactNode;
}

/** The year as a row of posters: counts and records, nothing estimated. */
export function RecapPage({ report }: { report: Report }) {
  const reel = useRef<HTMLUListElement>(null);
  const cards = makeCards(report);
  const { days } = report.recap;
  const slide = (step: number) =>
    reel.current?.scrollBy({ left: step * reel.current.clientWidth * 0.8, behavior: "smooth" });
  return (
    <div className="recap">
      <div className="wrap lead">
        <div>
          <h1>
            {days >= 330 ? "Your year" : `Your ${days} days`} in {cards.length} cards
          </h1>
          <p className="soft subtitle">Swipe. Every number is counted from the recording.</p>
        </div>
        <p className="steps">
          <button type="button" className="plain" onClick={() => slide(-1)}>
            Back
          </button>
          <button type="button" className="plain" onClick={() => slide(1)}>
            Next
          </button>
        </p>
      </div>
      {/* biome-ignore lint/a11y/noNoninteractiveTabindex: a scrolling area needs the keyboard */}
      <ul className="reel" ref={reel} tabIndex={0} aria-label="Recap cards">
        {cards.map((card) => (
          <li key={card.key} style={{ "--poster": card.color } as CSSProperties}>
            <p>{card.before}</p>
            <strong>{card.value}</strong>
            {card.picture}
            <p>{card.after}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}

function makeCards(report: Report): Card[] {
  const { recap, chronotype } = report;
  const cards: Card[] = [];
  if (recap.heart_beats !== null)
    cards.push({
      key: "beats",
      color: "#b3363e",
      before: "Your heart beat at least",
      value: `${large(recap.heart_beats)} times`,
      after: `Counted in the ${Math.round(recap.recorded_hours).toLocaleString("en")} hours the strap was listening.`,
      picture: <Beat />,
    });
  if (chronotype.status === "ok") {
    const bird = BIRDS[chronotype.bird];
    cards.push({
      key: "bird",
      color: "#7a4a2b",
      before: "Your bird is the",
      value: bird.name,
      after: `${bird.habit} On free days the middle of your night is at ${clock(chronotype.midpoint.value)}.`,
      picture: <Bird kind={chronotype.bird} />,
    });
  }
  const latest = findNight(report, recap.latest_night);
  if (latest)
    cards.push({
      key: "latest",
      color: "#20296b",
      before: "Your latest night began at",
      value: clock(latest.start),
      after: `${latest.day}. You still slept until ${clock(latest.end)}.`,
      picture: <Moon />,
    });
  if (recap.steps !== null)
    cards.push({
      key: "steps",
      color: "#176a62",
      before: "You took",
      value: `${large(recap.steps)} steps`,
      after: journey(recap.steps),
      picture: <Path />,
    });
  if (recap.workouts > 0)
    cards.push({
      key: "workouts",
      color: "#3d5a16",
      before: "You trained for",
      value: duration(recap.workout_hours),
      after: `${recap.workouts} ${recap.workouts === 1 ? "workout" : "workouts"}. The longest lasted ${duration(recap.longest_workout)}.`,
      picture: <Weight />,
    });
  const longest = findNight(report, recap.longest_night);
  if (longest)
    cards.push({
      key: "longest",
      color: "#4b3a9c",
      before: "Your longest night lasted",
      value: duration(longest.end - longest.start),
      after: `${longest.day}, from ${clock(longest.start)} to ${clock(longest.end)}.`,
      picture: <Bed />,
    });
  const morning = findNight(report, recap.earliest_morning);
  if (morning)
    cards.push({
      key: "morning",
      color: "#8a4a12",
      before: "Your earliest morning was at",
      value: clock(morning.end),
      after: `${morning.day}. Hopefully for a good reason.`,
      picture: <Sunrise />,
    });
  return cards;
}

/** A night by date of waking up, with its times in hours after midnight. */
function findNight(report: Report, date: string | null) {
  const night = report.nights.find((other) => other.date === date);
  if (!night) return null;
  const hours = (moment: string) => (Date.parse(`${moment}Z`) - toTime(night.date)) / 3_600_000;
  return {
    start: hours(night.start),
    end: hours(night.end),
    day: `The night before ${formatDate(toTime(night.date), "weekday")}`,
  };
}

function large(count: number): string {
  if (count < 1e6) return count.toLocaleString("en");
  const millions = count / 1e6;
  return `${millions.toFixed(millions < 10 ? 1 : 0)} million`;
}

const STEP_METERS = 0.7;
/** Straight lines from Berlin, in kilometers. */
const TRIPS: [number, string][] = [
  [16_100, "from Berlin to Sydney"],
  [8_900, "from Berlin to Tokyo"],
  [6_390, "from Berlin to New York"],
  [2_890, "from Berlin to Cairo"],
  [2_310, "from Berlin to Lisbon"],
  [1_870, "from Berlin to Madrid"],
  [1_180, "from Berlin to Rome"],
  [880, "from Berlin to Paris"],
  [255, "from Berlin to Hamburg"],
];

function journey(steps: number): string {
  const distance = (steps * STEP_METERS) / 1000;
  const about = `At 70 cm a step that is about ${Math.round(distance).toLocaleString("en")} km`;
  const trip = TRIPS.find(([length]) => distance >= length);
  return trip ? `${about}, farther than ${trip[1]}.` : `${about}.`;
}

const Poster = ({ children }: { children: ReactNode }) => (
  <svg viewBox="0 0 280 150" aria-hidden="true">
    {children}
  </svg>
);

const BEAT = "h22l5-8 5 8 6 6 6-52 6 74 6-28h14";
const Beat = () => (
  <Poster>
    <path className="stroke" d={`M0 80${BEAT}${BEAT}${BEAT}${BEAT}`} />
  </Poster>
);

const STARS = Array.from({ length: 36 }, (_, index) => ({
  x: (index * 73) % 280,
  y: (index * 47) % 150,
  r: 0.6 + (index % 4) * 0.4,
}));
const Moon = () => (
  <Poster>
    {STARS.map((star) => (
      <circle key={`${star.x} ${star.y}`} cx={star.x} cy={star.y} r={star.r} fill="#fff" />
    ))}
    <circle cx={200} cy={70} r={38} fill="#f4e3b4" />
    <circle cx={184} cy={60} r={35} fill="var(--poster)" />
  </Poster>
);

const Path = () => (
  <Poster>
    <path className="stroke dots" d="M20 128C80 128 60 70 130 78S190 30 262 24" />
    <circle cx={20} cy={128} r={9} fill="#fff" />
    <path d="M262 28c-18-22-11-36 0-36s18 14 0 36Z" fill="#ffb35c" />
  </Poster>
);

const Bed = () => (
  <Poster>
    <rect x={20} y={70} width={240} height={46} rx={14} fill="#8a90ff" />
    <rect x={30} y={52} width={70} height={34} rx={14} fill="#fff" />
    <path d="M104 66H246Q260 66 260 82V104H92Q92 72 104 66Z" fill="#c4c7ff" />
    <path className="stroke legs" d="M24 116V134M256 116V134" />
  </Poster>
);

const Weight = () => (
  <Poster>
    <path className="stroke" d="M70 78H210" />
    <rect x={44} y={34} width={22} height={88} rx={9} fill="#cfe59a" />
    <rect x={72} y={48} width={16} height={60} rx={7} fill="#fff" />
    <rect x={192} y={48} width={16} height={60} rx={7} fill="#fff" />
    <rect x={214} y={34} width={22} height={88} rx={9} fill="#cfe59a" />
  </Poster>
);

const RAYS = [-60, -30, 0, 30, 60];
const Sunrise = () => (
  <Poster>
    {RAYS.map((angle) => (
      <path key={angle} className="stroke" d="M140 34V16" transform={`rotate(${angle} 140 110)`} />
    ))}
    <path d="M84 110a56 56 0 0 1 112 0Z" fill="#ffd27a" />
    <path className="stroke" d="M10 112H270" />
  </Poster>
);
