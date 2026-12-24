import {
  type KeyboardEvent,
  memo,
  type PointerEvent,
  useCallback,
  useEffect,
  useState,
} from "react";
import { clock, DAY, duration, formatDate, monthStarts, thin } from "../format";
import type { Calendar, Night } from "./nights";
import { nearest, range } from "./Plot";
import { followPointer } from "./Tooltip";

const INNER = 84;
const OUTER = 176;
/** Radians left empty at the top, between the last night and the first. The hours are written there. */
const GAP = 0.24;

interface Geometry {
  hours: [number, number];
  /** Position of an hour of a day, with the center of the wheel at 0, 0. */
  at: (day: number, hour: number) => [number, number];
}

function geometry({ nights, days }: Calendar): Geometry {
  const hours: [number, number] = [
    Math.floor(Math.min(...nights.map((night) => night.start))),
    Math.ceil(Math.max(...nights.map((night) => night.end))),
  ];
  return {
    hours,
    at: (day, hour) => {
      const angle = GAP / 2 + ((day + 0.5) / days.length) * (2 * Math.PI - GAP);
      const radius = INNER + ((hour - hours[0]) / (hours[1] - hours[0])) * (OUTER - INNER);
      return [Math.sin(angle) * radius, -Math.cos(angle) * radius];
    },
  };
}

interface Props {
  calendar: Calendar;
  average: number;
  /** Called with every night that is selected, and not when the selection ends. */
  onSelect: (night: Night) => void;
}

/** Every night as a ray: from falling asleep, near the center, to waking up. */
export function Wheel({ calendar, average, onSelect }: Props) {
  const [current, setCurrent] = useState<Night | null>(null);
  useEffect(() => {
    if (current) onSelect(current);
  }, [current, onSelect]);
  const clear = useCallback(() => setCurrent(null), []);
  useEffect(clear, [clear, calendar]);
  const { nights, days } = calendar;

  function follow(event: PointerEvent<HTMLDivElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    const x = event.clientX - box.left - box.width / 2;
    const y = event.clientY - box.top - box.height / 2;
    if (Math.hypot(x, y) < (box.width * INNER) / 2 / 400) return clear();
    const angle = (Math.atan2(x, -y) + 2 * Math.PI) % (2 * Math.PI);
    const day = ((angle - GAP / 2) / (2 * Math.PI - GAP)) * days.length - 0.5;
    setCurrent(nearest(nights, day, (night) => night.day));
  }

  function step(event: KeyboardEvent) {
    const move = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[event.key];
    if (!move) return;
    event.preventDefault();
    const index = current ? nights.indexOf(current) + move : 0;
    setCurrent(nights[(index + nights.length) % nights.length] ?? null);
  }

  const lines = current
    ? [
        formatDate(current.time, "weekdayShort"),
        duration(current.end - current.start),
        `${clock(current.start)} to ${clock(current.end)}`,
      ]
    : ["Average night", duration(average), `${nights.length} nights`];
  return (
    <div
      className="wheel"
      tabIndex={0}
      role="slider"
      aria-label="Every night, one ray each. The arrow keys move from night to night."
      aria-valuemin={1}
      aria-valuemax={nights.length}
      aria-valuenow={current ? nights.indexOf(current) + 1 : 1}
      aria-valuetext={lines.join(", ")}
      {...followPointer(follow, clear)}
      onBlur={clear}
      onKeyDown={step}
    >
      <svg viewBox="-200 -200 400 400" aria-hidden="true">
        <Rays calendar={calendar} />
        {current && <Hand calendar={calendar} night={current} />}
        <text textAnchor="middle" y={-26}>
          {lines[0]}
        </text>
        <text className="strong length" textAnchor="middle" y={6}>
          {lines[1]}
        </text>
        <text textAnchor="middle" y={29}>
          {lines[2]}
        </text>
      </svg>
    </div>
  );
}

function Hand({ calendar, night }: { calendar: Calendar; night: Night }) {
  const { at } = geometry(calendar);
  const [[x1, y1], [x2, y2]] = [at(night.day, night.start), at(night.day, night.end)];
  return <line className="hand" {...{ x1, y1, x2, y2 }} />;
}

/** Kept apart, because hundreds of rays need not be drawn again while a finger moves. */
const Rays = memo(function Rays({ calendar }: { calendar: Calendar }) {
  const { hours, at } = geometry(calendar);
  const marks = range(Math.ceil(hours[0] / 6) * 6, Math.floor(hours[1] / 6) * 6, 6);
  // The first month too, if most of it is there
  const early = new Date(calendar.first).getUTCDate() - 1;
  const months = thin(
    [
      ...(early < 10 ? [calendar.first - early * DAY] : []),
      ...monthStarts(calendar.first, calendar.last),
    ],
    14,
  );
  const width = Math.min(9, Math.max(1.3, (INNER * 5.4) / calendar.days.length));
  return (
    <>
      {marks.map((hour) => {
        const radius = -at(-0.5 - (GAP / 2 / (2 * Math.PI - GAP)) * calendar.days.length, hour)[1];
        return (
          <g key={hour}>
            <circle className="ring" r={radius} />
            <text className="hour" textAnchor="middle" y={4 - radius}>
              {clock(hour).slice(0, 2)}
            </text>
          </g>
        );
      })}
      {calendar.nights.map((night) => {
        const [x1, y1] = at(night.day, night.start);
        const [x2, y2] = at(night.day, night.end);
        const [cx, cy] = at(night.day, night.end + 0.45);
        return (
          <g key={night.day} className={`ray ${night.kind}`}>
            <line {...{ x1, y1, x2, y2 }} strokeWidth={width} />
            {night.kind === "free" && <circle {...{ cx, cy }} r={1.6} />}
          </g>
        );
      })}
      {months.map((time) => {
        // In the middle of the month, outside the longest ray
        const [x, y] = at((time - calendar.first) / DAY + 14, hours[1]);
        return (
          <text key={time} x={x * 1.07} y={y * 1.07 + 4} textAnchor="middle">
            {formatDate(time, "month")}
          </text>
        );
      })}
    </>
  );
});
