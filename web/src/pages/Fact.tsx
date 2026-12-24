import type { ReactNode } from "react";

/** One number with its name, inside a list with the class `facts`. */
export const Fact = ({ name, children }: { name: string; children: ReactNode }) => (
  <div>
    <dt className="soft">{name}</dt>
    <dd>{children}</dd>
  </div>
);
