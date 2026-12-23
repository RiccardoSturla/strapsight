import {
  type PointerEvent,
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

/**
 * Follow the mouse while it is over a chart. A finger leaves the chart as soon as it is lifted, so
 * the last point touched stays selected. A cancelled touch was the start of a scroll.
 */
export function followPointer<T>(select: (event: PointerEvent<T>) => void, clear: () => void) {
  return {
    onPointerDown: select,
    onPointerMove: select,
    onPointerCancel: clear,
    onPointerLeave: (event: PointerEvent<T>) => {
      if (event.pointerType !== "touch") clear();
    },
  };
}

interface Props {
  x: number;
  y: number;
  width: number;
  /** Called when something outside the chart is pressed. */
  onDismiss: () => void;
  children: ReactNode;
}

/** A label next to a point of a chart, moved to the other side when it would not fit. */
export function Tooltip(props: Props) {
  const { onDismiss } = props;
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState(0);
  useLayoutEffect(() => setSize(ref.current?.offsetWidth ?? 0));
  useEffect(() => {
    const press = (event: Event) => {
      if (!ref.current?.parentElement?.contains(event.target as Node)) onDismiss();
    };
    document.addEventListener("pointerdown", press);
    return () => document.removeEventListener("pointerdown", press);
  }, [onDismiss]);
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
