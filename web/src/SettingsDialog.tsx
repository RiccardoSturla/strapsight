import { type FormEvent, useEffect, useRef, useState } from "react";
import { duration } from "./format";
import type { Settings } from "./types";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const TARGETS = Array.from({ length: 17 }, (_, index) => 4 + index / 2);

export function FreeDays(props: { value: number[]; onChange: (value: number[]) => void }) {
  const { value, onChange } = props;
  return (
    <fieldset className="days">
      <legend>Free days</legend>
      {WEEKDAYS.map((name, day) => (
        <label key={name}>
          <input
            type="checkbox"
            checked={value.includes(day)}
            onChange={(event) =>
              onChange(
                event.target.checked ? [...value, day] : value.filter((other) => other !== day),
              )
            }
          />
          {name}
        </label>
      ))}
    </fieldset>
  );
}

const BODY = [
  { name: "age", label: "Age", min: 18, max: 100, step: 1 },
  { name: "height", label: "Height, cm", min: 120, max: 230, step: "any" },
  { name: "weight", label: "Weight, kg", min: 30, max: 300, step: "any" },
] as const;

export function AboutYou(props: {
  settings: Settings;
  onChange: (part: Partial<Settings>) => void;
}) {
  return (
    <fieldset>
      <legend>About you, optional</legend>
      <div className="about">
        {BODY.map(({ name, label, ...limits }) => (
          <label className="field" key={name}>
            {label}
            <input
              type="number"
              inputMode={name === "age" ? "numeric" : "decimal"}
              {...limits}
              value={props.settings[name] ?? ""}
              onChange={(event) => props.onChange({ [name]: event.target.valueAsNumber || null })}
            />
          </label>
        ))}
        <label className="field">
          Sex
          <select
            value={props.settings.sex ?? ""}
            onChange={(event) =>
              props.onChange({ sex: (event.target.value || null) as Settings["sex"] })
            }
          >
            <option value="">Not given</option>
            <option value="female">Female</option>
            <option value="male">Male</option>
          </select>
        </label>
      </div>
      <p className="hint">
        Only for the body age. Weight counts together with height. Sex changes the goal of the heart
        rate.
      </p>
    </fieldset>
  );
}

export function HomeZone(props: { value: string; onChange: (value: string) => void }) {
  const zones = new Set([props.value, ...Intl.supportedValuesOf("timeZone")]);
  return (
    <label className="field">
      Home time zone
      <select value={props.value} onChange={(event) => props.onChange(event.target.value)}>
        {[...zones].map((zone) => (
          <option key={zone}>{zone}</option>
        ))}
      </select>
    </label>
  );
}

interface Props {
  settings: Settings;
  /** The demo has its own home time zone. */
  withHomeZone: boolean;
  onSave: (settings: Settings) => void;
  onClose: () => void;
}

export function SettingsDialog({ settings, withHomeZone, onSave, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState(settings);
  const change = (part: Partial<Settings>) => setDraft({ ...draft, ...part });
  useEffect(() => dialog.current?.showModal(), []);

  function save(event: FormEvent) {
    event.preventDefault();
    onSave({ ...draft, holidays: draft.holidays.filter((period) => period.first && period.last) });
  }

  const setHoliday = (index: number, part: Partial<Settings["holidays"][number]>) =>
    change({
      holidays: draft.holidays.map((period, other) =>
        other === index ? { ...period, ...part } : period,
      ),
    });

  return (
    <dialog ref={dialog} onClose={onClose} aria-labelledby="settings-title">
      <form onSubmit={save}>
        <h2 id="settings-title">Settings</h2>
        <FreeDays
          value={draft.free_weekdays}
          onChange={(days) => change({ free_weekdays: days })}
        />

        <fieldset>
          <legend>Holidays</legend>
          <p className="soft">Other days off, first and last day.</p>
          {draft.holidays.map((period, index) => (
            <div className="period" key={index}>
              <input
                type="date"
                required
                aria-label="First day of the holiday"
                value={period.first}
                onChange={(event) => setHoliday(index, { first: event.target.value })}
              />
              <input
                type="date"
                required
                aria-label="Last day of the holiday"
                min={period.first}
                value={period.last}
                onChange={(event) => setHoliday(index, { last: event.target.value })}
              />
              <button
                type="button"
                className="plain"
                onClick={() =>
                  change({ holidays: draft.holidays.filter((_, other) => other !== index) })
                }
              >
                Remove
              </button>
            </div>
          ))}
          <button
            type="button"
            className="plain"
            onClick={() => change({ holidays: [...draft.holidays, { first: "", last: "" }] })}
          >
            Add a holiday
          </button>
        </fieldset>

        <label className="field">
          Sleep target
          <select
            value={draft.sleep_target}
            onChange={(event) => change({ sleep_target: Number(event.target.value) })}
          >
            {TARGETS.map((target) => (
              <option key={target} value={target}>
                {duration(target)}
              </option>
            ))}
          </select>
        </label>

        <AboutYou settings={draft} onChange={change} />

        <fieldset>
          <legend>Period to analyse</legend>
          <p className="soft">Leave empty for the whole recording.</p>
          <div className="period">
            <input
              type="date"
              aria-label="First day"
              value={draft.first_day ?? ""}
              onChange={(event) => change({ first_day: event.target.value || null })}
            />
            <input
              type="date"
              aria-label="Last day"
              min={draft.first_day ?? undefined}
              value={draft.last_day ?? ""}
              onChange={(event) => change({ last_day: event.target.value || null })}
            />
          </div>
        </fieldset>

        {withHomeZone && (
          <HomeZone value={draft.home_zone} onChange={(zone) => change({ home_zone: zone })} />
        )}
        <div className="actions">
          <button type="submit" className="primary">
            Update the report
          </button>
          <button type="button" className="plain" onClick={() => dialog.current?.close()}>
            Cancel
          </button>
        </div>
      </form>
    </dialog>
  );
}
