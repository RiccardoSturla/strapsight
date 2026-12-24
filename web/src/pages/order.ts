import { useState } from "react";

const KEY = "strapsight.year";

/** Turn a stored order into one with every part exactly once. A new part follows its neighbor. */
export function complete<T extends string>(stored: unknown, all: readonly T[]): T[] {
  const known = Array.isArray(stored) ? all.filter((part) => stored.includes(part)) : [];
  const order = known.sort((a, b) => (stored as T[]).indexOf(a) - (stored as T[]).indexOf(b));
  all.forEach((part, index) => {
    const before = all[index - 1];
    if (!order.includes(part)) order.splice(before ? order.indexOf(before) + 1 : 0, 0, part);
  });
  return order;
}

export function move<T>(items: T[], from: number, to: number): T[] {
  const rest = items.filter((_, index) => index !== from);
  return [...rest.slice(0, to), items[from] as T, ...rest.slice(to)];
}

function read(): unknown {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "null");
  } catch {
    return null;
  }
}

/** The order of the parts of a page, kept in the browser. It says nothing about the export. */
export function useOrder<T extends string>(all: readonly T[]) {
  const [order, setOrder] = useState(() => complete(read(), all));
  function change(next: T[]) {
    setOrder(next);
    try {
      if (next.join() === all.join()) localStorage.removeItem(KEY);
      else localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      // For example when the browser blocks storage: the order then lasts until the page is closed
    }
  }
  return [order, change] as const;
}
