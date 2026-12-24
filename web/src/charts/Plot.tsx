import { type ReactNode, useCallback, useState } from "react";
import { followPointer, Tooltip } from "./Tooltip";
import { useWidth } from "./useWidth";

const MARGIN = { left: 52, right: 14, top: 12, bottom: 30 };

export type Scale = (value: number) => number;
type Range = [number, number];

interface Props {
  label: string;
  height?: number;
  x: Range;
  y: Range;
  xTicks: number[];
  yTicks: number[];
  formatX: (value: number) => string;
  formatY: (value: number) => string;
  /** Draws the data, given the scales and the left and right edges. */
  children: (x: Scale, y: Scale, edges: Range) => ReactNode;
  /** What to say about the point nearest to the pointer. */
  describe: (x: number) => { x: number; text: ReactNode } | null;
  /** Called when a point is pressed, if the chart leads somewhere. */
  onSelect?: (x: number) => void;
}

/** Axes, grid and tooltip shared by the small charts. */
export function Plot(props: Props) {
  const { height = 250 } = props;
  const [ref, width] = useWidth<HTMLDivElement>();
  const [pointer, setPointer] = useState<number | null>(null);
  const clear = useCallback(() => setPointer(null), []);
  const edges: Range = [MARGIN.left, width - MARGIN.right];
  const x: Scale = (value) =>
    edges[0] + ((value - props.x[0]) / (props.x[1] - props.x[0])) * (edges[1] - edges[0]);
  const bottom = height - MARGIN.bottom;
  const y: Scale = (value) =>
    bottom - ((value - props.y[0]) / (props.y[1] - props.y[0])) * (bottom - MARGIN.top);
  const found = pointer === null ? null : props.describe(pointer);

  const at = (event: { clientX: number; currentTarget: SVGSVGElement }) => {
    const from = event.clientX - event.currentTarget.getBoundingClientRect().left;
    const share = (from - edges[0]) / (edges[1] - edges[0]);
    return props.x[0] + share * (props.x[1] - props.x[0]);
  };

  return (
    <div className="plot" ref={ref}>
      {width > 0 && (
        // biome-ignore lint/a11y/useKeyWithClickEvents: every page has another way to choose
        <svg
          height={height}
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label={props.label}
          {...followPointer<SVGSVGElement>((event) => setPointer(at(event)), clear)}
          onClick={props.onSelect && ((event) => props.onSelect?.(at(event)))}
        >
          <rect width={width} height={height} fill="transparent" />
          {props.yTicks.map((tick) => (
            <g key={tick}>
              <line className="grid" x1={edges[0]} x2={edges[1]} y1={y(tick)} y2={y(tick)} />
              <text x={edges[0] - 10} y={y(tick) + 4} textAnchor="end">
                {props.formatY(tick)}
              </text>
            </g>
          ))}
          {props.xTicks.map((tick) => (
            <text key={tick} x={x(tick)} y={height - 8} textAnchor="middle">
              {props.formatX(tick)}
            </text>
          ))}
          {props.children(x, y, edges)}
          {found && (
            <line className="cursor" x1={x(found.x)} x2={x(found.x)} y1={MARGIN.top} y2={bottom} />
          )}
        </svg>
      )}
      {found && (
        <Tooltip x={x(found.x)} y={14} width={width} onDismiss={clear}>
          {found.text}
        </Tooltip>
      )}
    </div>
  );
}

/** An SVG path through the points, broken where a value is missing. */
export function linePath(points: [number, number | null][], x: Scale, y: Scale): string {
  let path = "";
  let drawing = false;
  for (const [at, value] of points) {
    if (value !== null) path += `${drawing ? "L" : "M"}${x(at).toFixed(1)} ${y(value).toFixed(1)}`;
    drawing = value !== null;
  }
  return path;
}

/** The item nearest to a position. */
export function nearest<T>(items: T[], position: number, at: (item: T) => number): T | null {
  let best: T | null = null;
  for (const item of items)
    if (best === null || Math.abs(at(item) - position) < Math.abs(at(best) - position)) best = item;
  return best;
}

export const range = (from: number, to: number, step: number) =>
  Array.from({ length: Math.round((to - from) / step) + 1 }, (_, index) => from + index * step);
