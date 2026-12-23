import { type ReactNode, useLayoutEffect, useRef, useState } from "react";

/** A label next to a point of a chart, moved to the other side when it would not fit. */
export function Tooltip(props: { x: number; y: number; width: number; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState(0);
  useLayoutEffect(() => setSize(ref.current?.offsetWidth ?? 0));
  const right = props.x + 14;
  const left = right + size > props.width ? props.x - size - 14 : right;
  return (
    <div
      className="tooltip"
      role="status"
      ref={ref}
      style={{ left: Math.max(4, left), top: props.y }}
    >
      {props.children}
    </div>
  );
}
