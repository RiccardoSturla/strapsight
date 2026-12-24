import { nearest } from "../charts/Plot";
import { formatDate, toTime } from "../format";

interface Props {
  /** In order, and possibly more than once. */
  dates: string[];
  index: number;
  /** What is chosen, such as "night". */
  name: string;
  label: string;
  onIndex: (index: number) => void;
}

/** One item at a time: the one before, the one after, or the closest to a date. */
export function Picker({ dates, index, name, label, onIndex }: Props) {
  const date = dates[index] ?? "";
  return (
    <div className="picker">
      <button
        type="button"
        aria-label={`Previous ${name}`}
        disabled={index === 0}
        onClick={() => onIndex(index - 1)}
      >
        ‹
      </button>
      <label>
        <span>{formatDate(toTime(date), "weekday")}</span>
        <input
          type="date"
          aria-label={label}
          min={dates[0]}
          max={dates.at(-1)}
          value={date}
          onChange={(event) => {
            const time = toTime(event.target.value);
            const next = nearest(dates, time, toTime);
            if (Number.isFinite(time) && next) onIndex(dates.indexOf(next));
          }}
        />
      </label>
      <button
        type="button"
        aria-label={`Next ${name}`}
        disabled={index === dates.length - 1}
        onClick={() => onIndex(index + 1)}
      >
        ›
      </button>
    </div>
  );
}
