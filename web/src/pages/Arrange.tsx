import { type PointerEvent, useEffect, useRef, useState } from "react";
import { move } from "./order";

interface Props<T extends string> {
  order: T[];
  names: Record<T, string>;
  onChange: (order: T[]) => void;
  /** Missing if this is already the original order. */
  onReset: (() => void) | undefined;
  onDone: () => void;
}

/** A list to drag, or to change with buttons. */
export function Arrange<T extends string>({ order, names, onChange, onReset, onDone }: Props<T>) {
  const list = useRef<HTMLOListElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const pressed = useRef<HTMLButtonElement | null>(null);
  const [dragged, setDragged] = useState<T | null>(null);
  const [said, setSaid] = useState("");

  useEffect(() => title.current?.focus(), []);

  function put(part: T, to: number) {
    const from = order.indexOf(part);
    const target = Math.max(0, Math.min(to, order.length - 1));
    if (from === target) return;
    onChange(move(order, from, target));
    setSaid(`${names[part]} is now ${target + 1} of ${order.length}.`);
  }

  // The browser drops the focus from an element that changes place
  useEffect(() => {
    if (pressed.current?.disabled) title.current?.focus();
    else pressed.current?.focus();
    pressed.current = null;
  }, [order]);

  function drag(event: PointerEvent) {
    const box = list.current?.getBoundingClientRect();
    if (!dragged || !box) return;
    put(dragged, Math.floor(((event.clientY - box.top) / box.height) * order.length));
  }

  return (
    <section className="wrap arrange">
      <h1 tabIndex={-1} ref={title}>
        Arrange your page
      </h1>
      <p className="soft">Drag the parts, or use the arrows. The order is kept in this browser.</p>
      <div className="actions">
        <button type="button" className="primary" onClick={onDone}>
          Done
        </button>
        <button type="button" className="plain" disabled={!onReset} onClick={onReset}>
          Restore the original order
        </button>
      </div>
      <ol
        ref={list}
        onPointerMove={drag}
        onPointerUp={() => setDragged(null)}
        onPointerCancel={() => setDragged(null)}
      >
        {order.map((part, index) => (
          <li key={part} className={part === dragged ? "dragged" : undefined}>
            <span
              className="handle"
              aria-hidden="true"
              onPointerDown={(event) => {
                // The list keeps the finger, because the row itself changes place
                list.current?.setPointerCapture(event.pointerId);
                setDragged(part);
              }}
            >
              <svg viewBox="0 0 20 20" aria-hidden="true">
                <path d="M3 6H17M3 10H17M3 14H17" />
              </svg>
              {names[part]}
            </span>
            {([-1, 1] as const).map((step) => (
              <button
                key={step}
                type="button"
                aria-label={`Move ${names[part]} ${step < 0 ? "up" : "down"}`}
                disabled={index + step < 0 || index + step >= order.length}
                onClick={(event) => {
                  pressed.current = event.currentTarget;
                  put(part, index + step);
                }}
              >
                <svg viewBox="0 0 20 20" aria-hidden="true">
                  <path d={step < 0 ? "M5 12L10 7L15 12" : "M5 8L10 13L15 8"} />
                </svg>
              </button>
            ))}
          </li>
        ))}
      </ol>
      <p className="hidden" role="status">
        {said}
      </p>
    </section>
  );
}
