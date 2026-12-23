import { type KeyboardEvent, memo, type PointerEvent, useCallback, useState } from "react";
import { clock, DAY, duration, formatDate, monthStarts } from "../format";
import type { SocialJetLag } from "../types";
import type { Calendar, Day, Kind, Night } from "./nights";
import { nearest, range, type Scale } from "./Plot";
import { followPointer, Tooltip } from "./Tooltip";
import { useWidth } from "./useWidth";

/** How the same picture is read: every night, the middle of each one, or the last days only. */
export type Reading = "all" | "midpoints" | "recent";

const NAMES: Record<Kind, string> = {
  work: "Before a workday",
  free: "Before a free day",
  away: "Away from home",
};
const RECENT_DAYS = 14;
const INCOMPLETE = 0.8;

interface Props {
  calendar: Calendar;
  reading: Reading;
  jetLag: SocialJetLag | null;
}

interface Layout {
  /** On phones the days run downwards. */
  vertical: boolean;
  width: number;
  height: number;
  along: Scale;
  across: Scale;
  hours: [number, number];
  thickness: number;
  start: number;
  end: number;
}

function layoutFor(width: number, calendar: Calendar): Layout {
  const { nights, days } = calendar;
  const hours: [number, number] = [
    Math.floor(Math.min(...nights.map((night) => night.start)) / 2) * 2,
    Math.ceil(Math.max(...nights.map((night) => night.end)) / 2) * 2,
  ];
  const vertical = width < 700;
  const side = Math.max(58, (width - 1160) / 2);
  const margin = vertical
    ? { left: 44, right: 52, top: 34, bottom: 14 }
    : { left: side, right: Math.max(24, (width - 1160) / 2), top: 26, bottom: 82 };
  const height = vertical ? Math.min(days.length * 8, 680) + 48 : 540;
  const [start, end] = vertical
    ? [margin.top, height - margin.bottom]
    : [margin.left, width - margin.right];
  const [from, to] = vertical
    ? [margin.left, width - margin.right]
    : [margin.top, height - margin.bottom];
  const step = (end - start) / days.length;
  return {
    vertical,
    width,
    height,
    hours,
    start,
    end,
    along: (day) => start + day * step,
    across: (hour) => from + ((hour - hours[0]) / (hours[1] - hours[0])) * (to - from),
    thickness: Math.min(14, Math.max(1.3, step - Math.min(2, step * 0.3))),
  };
}

/** One bar per night, from falling asleep to waking up. */
export function Actogram({ calendar, reading, jetLag }: Props) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [current, setCurrent] = useState<Night | null>(null);
  const clear = useCallback(() => setCurrent(null), []);
  const layout = width > 0 ? layoutFor(width, calendar) : null;

  function follow(event: PointerEvent<HTMLDivElement>) {
    if (!layout) return;
    const box = event.currentTarget.getBoundingClientRect();
    const at = layout.vertical ? event.clientY - box.top : event.clientX - box.left;
    const day = ((at - layout.start) / (layout.end - layout.start)) * calendar.days.length - 0.5;
    setCurrent(nearest(calendar.nights, day, (night) => night.day));
  }

  function step(event: KeyboardEvent) {
    const move = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    if (!move) return;
    event.preventDefault();
    const index = current ? calendar.nights.indexOf(current) + move : calendar.nights.length - 1;
    setCurrent(calendar.nights[Math.max(0, Math.min(index, calendar.nights.length - 1))] ?? null);
  }

  const { nights } = calendar;
  return (
    <div
      className="actogram"
      ref={ref}
      tabIndex={0}
      role="slider"
      aria-label="Every night, one bar each. The arrow keys move from night to night."
      aria-valuemin={1}
      aria-valuemax={nights.length}
      aria-valuenow={current ? nights.indexOf(current) + 1 : nights.length}
      aria-valuetext={current ? describe(current) : "No night selected"}
      {...followPointer(follow, clear)}
      onBlur={clear}
      onKeyDown={step}
    >
      {layout && (
        <svg
          height={layout.height}
          viewBox={`0 0 ${layout.width} ${layout.height}`}
          aria-hidden="true"
        >
          <Marks calendar={calendar} reading={reading} jetLag={jetLag} width={width} />
          {current && <Cursor layout={layout} day={current.day} />}
        </svg>
      )}
      {layout && current && (
        <NightTooltip layout={layout} calendar={calendar} night={current} onDismiss={clear} />
      )}
    </div>
  );
}

const describe = (night: Night) =>
  `${formatDate(night.time, "weekday")}: ${clock(night.start)} to ${clock(night.end)}. ${NAMES[night.kind]}.`;

function Cursor({ layout, day }: { layout: Layout; day: number }) {
  const at = layout.along(day) + layout.thickness / 2;
  const [from, to] = layout.hours.map(layout.across);
  const line = layout.vertical
    ? { x1: from, x2: to, y1: at, y2: at }
    : { x1: at, x2: at, y1: from, y2: to };
  return <line className="cursor" {...line} />;
}

function NightTooltip(props: {
  layout: Layout;
  calendar: Calendar;
  night: Night;
  onDismiss: () => void;
}) {
  const { layout, calendar, night } = props;
  const known = calendar.days[night.day]?.known ?? 1;
  const at = layout.along(night.day);
  return (
    <Tooltip
      x={layout.vertical ? 60 : at}
      y={layout.vertical ? Math.max(0, at - 96) : 34}
      width={layout.width}
      onDismiss={props.onDismiss}
    >
      <b>{formatDate(night.time, "weekday")}</b>
      <br />
      {clock(night.start)} to {clock(night.end)}, {duration(night.end - night.start)}
      <br />
      {NAMES[night.kind]}
      {known < INCOMPLETE && (
        <>
          <br />
          Incomplete day, {duration(known * 24)} of data
        </>
      )}
    </Tooltip>
  );
}

/** Everything that does not follow the pointer, drawn once. */
const Marks = memo(function Marks(props: Props & { width: number }) {
  const { calendar, reading, jetLag } = props;
  const layout = layoutFor(props.width, calendar);
  const { vertical, along, across, thickness, hours } = layout;
  const recentFrom = calendar.days.length - RECENT_DAYS;
  const faded = (night: Night) =>
    reading === "midpoints" || (reading === "recent" && night.day < recentFrom);

  return (
    <>
      <Axes layout={layout} calendar={calendar} />
      {calendar.nights.map((night) => {
        const [from, to] = [across(night.start), across(night.end)];
        const place = vertical
          ? { x: from, y: along(night.day), width: to - from, height: thickness }
          : { x: along(night.day), y: from, width: thickness, height: to - from };
        return (
          <rect
            key={night.day}
            className={`night ${night.kind}`}
            opacity={faded(night) ? 0.2 : 1}
            rx={Math.min(3, thickness / 2)}
            {...place}
          />
        );
      })}
      <Strips layout={layout} calendar={calendar} />
      {reading === "midpoints" && jetLag && (
        <Midpoints layout={layout} nights={calendar.nights} jetLag={jetLag} />
      )}
      {reading === "recent" && <Recent layout={layout} from={recentFrom} top={across(hours[0])} />}
      {reading === "all" && !vertical && <Trips layout={layout} nights={calendar.nights} />}
    </>
  );
});

function Axes({ layout, calendar }: { layout: Layout; calendar: Calendar }) {
  const { vertical, across, along, hours, start, end, height } = layout;
  const months = monthStarts(calendar.first, calendar.last);
  return (
    <>
      {range(hours[0], hours[1], vertical ? 4 : 2).map((hour) => {
        const at = across(hour);
        return vertical ? (
          <g key={hour}>
            <line className="grid" x1={at} x2={at} y1={start} y2={end} />
            <text x={at} y={start - 12} textAnchor="middle">
              {clock(hour)}
            </text>
          </g>
        ) : (
          <g key={hour}>
            <line className="grid" x1={start} x2={end} y1={at} y2={at} />
            <text x={start - 12} y={at + 4} textAnchor="end">
              {clock(hour)}
            </text>
          </g>
        );
      })}
      {months.map((month) => {
        const at = along((month - calendar.first) / DAY);
        const year =
          new Date(month).getUTCMonth() === 0 ? ` ${new Date(month).getUTCFullYear()}` : "";
        return (
          <text
            key={month}
            x={vertical ? 4 : at}
            y={vertical ? at + 10 : height - 14}
            textAnchor={vertical ? "start" : "middle"}
          >
            {formatDate(month, "month")}
            {!vertical && year}
          </text>
        );
      })}
    </>
  );
}

/** Two rows that repeat in position what color says, and show the days with little data. */
function Strips({ layout, calendar }: { layout: Layout; calendar: Calendar }) {
  const { vertical, along, start, end, thickness, width } = layout;
  const edge = layout.across(layout.hours[1]);
  const place = (at: number, across: number, length: number) =>
    vertical
      ? { x: across, y: at, width: 8, height: length }
      : { x: at, y: across, width: length, height: 8 };
  const row = (label: string, across: number, marked: (day: Day) => boolean) => (
    <>
      {vertical ? (
        <text transform={`translate(${across + 8} ${start - 4}) rotate(-90)`}>{label}</text>
      ) : (
        <text x={start - 12} y={across + 8} textAnchor="end">
          {label}
        </text>
      )}
      <rect className="track" {...place(start, across, end - start)} />
      {calendar.days.filter(marked).map(({ day }) => (
        <rect key={day} className="marked" {...place(along(day), across, thickness)} />
      ))}
    </>
  );
  return (
    <>
      {row("Free", vertical ? width - 25 : edge + 12, (day) => day.free)}
      {row("Gaps", vertical ? width - 12 : edge + 29, (day) => day.known < INCOMPLETE)}
    </>
  );
}

/** Circles before workdays and diamonds before free days, with the mean of each group. */
function Midpoints(props: { layout: Layout; nights: Night[]; jetLag: SocialJetLag }) {
  const { layout, nights, jetLag } = props;
  const { vertical, along, across, thickness, start, end } = layout;
  const size = vertical ? 2 : 3;
  const groups = [
    { label: `Workdays ${clock(jetLag.work_midpoint)}`, hour: jetLag.work_midpoint },
    { label: `Free days ${clock(jetLag.free_midpoint)}`, hour: jetLag.free_midpoint },
  ].sort((a, b) => a.hour - b.hour);
  return (
    <>
      {nights.map((night) => {
        if (night.midpoint === null) return null;
        const [a, b] = [along(night.day) + thickness / 2, across(night.midpoint)];
        const [x, y] = vertical ? [b, a] : [a, b];
        return night.kind === "free" ? (
          <path
            key={night.day}
            className="free"
            d={`M${x} ${y - size * 1.4}l${size * 1.4} ${size * 1.4}l${-size * 1.4} ${size * 1.4}l${-size * 1.4} ${-size * 1.4}z`}
          />
        ) : (
          <circle key={night.day} className="work" cx={x} cy={y} r={size} />
        );
      })}
      {groups.map(({ label, hour }, index) => {
        const at = across(hour);
        if (vertical)
          return <line key={label} className="mean" x1={at} x2={at} y1={start} y2={end} />;
        return (
          <g key={label}>
            <line className="mean" x1={start} x2={end} y1={at} y2={at} />
            <text className="strong halo" x={start + 8} y={index === 0 ? at - 10 : at + 20}>
              {label}
            </text>
          </g>
        );
      })}
    </>
  );
}

function Recent({ layout, from, top }: { layout: Layout; from: number; top: number }) {
  const [a, b] = [layout.along(Math.max(0, from)), layout.end];
  return layout.vertical ? (
    <>
      <line className="bracket" x1={layout.width - 38} x2={layout.width - 38} y1={a} y2={b} />
      <text className="strong halo" x={layout.width - 46} y={a - 6} textAnchor="end">
        Last {RECENT_DAYS} days
      </text>
    </>
  ) : (
    <>
      <line className="bracket" x1={a} x2={b} y1={top - 6} y2={top - 6} />
      <text className="strong" x={b} y={top - 13} textAnchor="end">
        Last {RECENT_DAYS} days
      </text>
    </>
  );
}

function Trips({ layout, nights }: { layout: Layout; nights: Night[] }) {
  const trips: { from: number; to: number }[] = [];
  nights.forEach((night, index) => {
    if (night.kind !== "away") return;
    const open = trips.at(-1);
    if (open && nights[index - 1]?.kind === "away") open.to = night.day;
    else trips.push({ from: night.day, to: night.day });
  });
  const y = layout.across(layout.hours[0]) - 8;
  return trips.map(({ from, to }) => (
    <text
      key={from}
      className="strong"
      x={layout.along((from + to + 1) / 2)}
      y={y}
      textAnchor="middle"
    >
      Trip
    </text>
  ));
}
