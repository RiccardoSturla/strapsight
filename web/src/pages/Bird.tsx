import type { Chronotype } from "../types";

type Kind = Chronotype["bird"];

interface Text {
  name: string;
  /** How the group compares with the people of the study. The limits are in Python. */
  place: string;
  habit: string;
}

export const BIRDS: Record<Kind, Text> = {
  skylark: {
    name: "Skylark",
    place: "Earlier than 3 in 4 people",
    habit: "It sings before the sun is up, and so could you.",
  },
  robin: {
    name: "Robin",
    place: "In the middle, on the early side",
    habit: "First at dawn, and still around at dusk.",
  },
  nightingale: {
    name: "Nightingale",
    place: "In the middle, on the late side",
    habit: "At its best once the others have stopped singing.",
  },
  nightjar: {
    name: "Nightjar",
    place: "Later than 3 in 4 people",
    habit: "It wakes up at dusk. Mornings are for other birds.",
  },
  owl: {
    name: "Tawny owl",
    place: "Very late, beyond most night people",
    habit: "The night is not when its day ends. It is the day.",
  },
};

const COLORS: Record<Kind, { body: string; wing: string; belly: string; sky: string }> = {
  skylark: { body: "#c9a06a", wing: "#86603c", belly: "#f3e3c3", sky: "#ffd27a" },
  robin: { body: "#a58a6b", wing: "#6d5641", belly: "#e8622c", sky: "#ffb27a" },
  nightingale: { body: "#b0703f", wing: "#7a4526", belly: "#ecd6b8", sky: "#f7a8a0" },
  nightjar: { body: "#c98f5c", wing: "#7a4f3c", belly: "#f0cfa0", sky: "#f4e3b4" },
  owl: { body: "#a8794f", wing: "#6b4830", belly: "#ecd8b4", sky: "#e6ebff" },
};

/** The bird of a chronotype on its branch, in front of the sun or the moon. */
export function Bird({ kind }: { kind: Kind }) {
  const color = COLORS[kind];
  return (
    <svg viewBox="0 0 150 62" className="bird" aria-hidden="true">
      <circle cx="104" cy="25" r="22" fill={color.sky} />
      {kind === "owl" && <circle cx="95" cy="18" r="19" fill="var(--poster, var(--card))" />}
      <path d="M0 53H150" stroke="#9a7a63" strokeWidth="5" strokeLinecap="round" />
      {kind === "owl" ? <Owl {...color} /> : <Songbird {...color} kind={kind} />}
    </svg>
  );
}

function Songbird(props: { body: string; wing: string; belly: string; kind: Kind }) {
  const { body, wing, belly, kind } = props;
  const low = kind === "nightjar";
  return (
    <>
      <path d={low ? "M22 45L4 49L24 50Z" : "M26 40L4 47L28 48Z"} fill={wing} />
      {!low && <path d="M52 48V53M60 48V53" stroke="#5a4632" strokeWidth="2" />}
      <path
        d="M14 46C28 44 36 36 47 28C55 21 67 18 75 23C82 26 87 31 91 33L82 36C80 45 68 51 54 51C40 52 26 50 14 46Z"
        fill={body}
      />
      <path d="M82 33C82 44 72 50 58 50C64 45 66 36 73 30Z" fill={belly} />
      <path d="M16 46C34 46 47 41 60 32C62 42 51 49 35 49Z" fill={wing} />
      {kind === "skylark" && <path d="M66 21L62 12L74 20Z" fill={wing} />}
      {kind === "nightjar" && (
        <path d="M24 45l10-2M32 47l12-4" stroke="#e8b98a" strokeWidth="1.5" />
      )}
      <path d="M81 29L92 32.5L81 35Z" fill="#3a2b20" />
      <circle cx="76" cy="28" r="3.2" fill="#17152b" />
      <circle cx="77" cy="27" r="1" fill="#fff" />
    </>
  );
}

function Owl({ body, wing, belly }: { body: string; wing: string; belly: string }) {
  return (
    <>
      <path d="M36 52C28 36 32 12 54 12C76 12 80 36 72 52Z" fill={body} />
      <path d="M38 12L46 15L36 24ZM70 12L62 15L72 24Z" fill={body} />
      <path d="M42 52C38 40 44 32 54 32C64 32 70 40 66 52Z" fill={belly} />
      <path
        d="M36 50C31 38 33 28 38 26C42 34 42 44 40 52ZM72 50C77 38 75 28 70 26C66 34 66 44 68 52Z"
        fill={wing}
      />
      <circle cx="46.5" cy="24" r="7" fill="#fff4d6" />
      <circle cx="61.5" cy="24" r="7" fill="#fff4d6" />
      <circle cx="47.5" cy="24" r="3.6" fill="#17152b" />
      <circle cx="60.5" cy="24" r="3.6" fill="#17152b" />
      <path d="M51 28H57L54 34Z" fill="#e0912f" />
    </>
  );
}
