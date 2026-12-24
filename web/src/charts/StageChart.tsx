import { clock, duration } from "../format";
import type { NightDetail } from "../types";
import { range } from "./Plot";
import { useWidth } from "./useWidth";

const ROWS = [
  ["WAKE", "Awake"],
  ["REM", "REM"],
  ["LIGHT", "Light"],
  ["DEEP", "Deep"],
] as const;
const [LEFT, RIGHT, ROW] = [52, 14, 34];

/** The stages of one night. Each has its own row, so the tones only help the eye. */
export function StageChart({ night, start }: { night: NightDetail; start: number }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const total = night.stages.reduce((sum, [, minutes]) => sum + minutes, 0);
  const x = (minute: number) => LEFT + (minute / total) * (width - LEFT - RIGHT);
  const end = start + total / 60;
  const step = total > 6 * 60 ? 2 : 1;
  let minute = 0;
  const blocks = night.stages.map(([stage, minutes]) => {
    const from = minute;
    minute += minutes;
    return { stage, from, minutes, row: ROWS.findIndex(([key]) => key === stage) };
  });
  return (
    <div className="plot" ref={ref}>
      {width > 0 && (
        <svg
          height={ROWS.length * ROW + 26}
          viewBox={`0 0 ${width} ${ROWS.length * ROW + 26}`}
          role="img"
          aria-label={`Stages of the night. ${ROWS.map(([key, name]) => `${name} ${duration(stageHours(night, key))}`).join(", ")}.`}
        >
          {ROWS.map(([key, name], row) => (
            <g key={key}>
              <line
                className="grid"
                x1={LEFT}
                x2={width - RIGHT}
                y1={(row + 1) * ROW}
                y2={(row + 1) * ROW}
              />
              <text x={LEFT - 10} y={row * ROW + 21} textAnchor="end">
                {name}
              </text>
            </g>
          ))}
          {blocks.map(({ stage, from, minutes, row }) =>
            row < 0 ? null : (
              <rect
                key={from}
                className={`stage ${stage}`}
                x={x(from)}
                width={Math.max(1.5, x(from + minutes) - x(from) - 0.8)}
                y={row * ROW + 4}
                height={ROW - 9}
                rx={3}
              />
            ),
          )}
          {range(Math.ceil(start / step) * step, Math.floor(end / step) * step, step).map(
            (hour) => (
              <text
                key={hour}
                x={x((hour - start) * 60)}
                y={ROWS.length * ROW + 20}
                textAnchor="middle"
              >
                {clock(hour)}
              </text>
            ),
          )}
        </svg>
      )}
    </div>
  );
}

export const stageHours = (night: NightDetail, wanted: string) =>
  night.stages.reduce((sum, [stage, minutes]) => sum + (stage === wanted ? minutes : 0), 0) / 60;
