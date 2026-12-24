import { type FormEvent, useState } from "react";
import { formatDate } from "../format";
import { AboutYou, FreeDays, HomeZone } from "../SettingsDialog";
import type { Config, Settings } from "../types";

export interface Export {
  file: File;
  password: string;
  /** When it was saved on this device, if it was. */
  savedOn?: string;
}

interface Props {
  config: Config;
  inBrowser: boolean;
  settings: Settings;
  /** Whether an export is open that will not be kept. */
  open: boolean;
  canKeep: boolean;
  /** When the export that the browser keeps was saved. */
  savedOn: string | undefined;
  onOpen: (settings: Settings, source: Export, keep: boolean) => Promise<void>;
  onClose: () => void;
  onDelete: () => void;
}

export function ExportPage(props: Props) {
  return props.config.mode === "private" ? <PrivatePage {...props} /> : <DemoPage />;
}

function PrivatePage(props: Props) {
  const { config, inBrowser, settings, open, canKeep, savedOn, onOpen, onClose, onDelete } = props;
  const [file, setFile] = useState<File | null>(null);
  const [password, setPassword] = useState("");
  const [draft, setDraft] = useState(settings);
  const [keep, setKeep] = useState(savedOn !== undefined);
  const [busy, setBusy] = useState(false);
  const tooLarge = file !== null && file.size > config.max_upload_bytes;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!file || tooLarge) return;
    setBusy(true);
    await onOpen(draft, { file, password }, keep);
    setBusy(false);
  }

  return (
    <div className="wrap start">
      <div>
        {open && (
          <section className="card saved">
            <h2>Your export is open</h2>
            <p className="soft">It is not saved, and is gone when you close it or the page.</p>
            <div className="actions">
              <a className="plain" href="#year">
                See the report
              </a>
              <button type="button" className="plain" onClick={onClose}>
                Close it
              </button>
            </div>
          </section>
        )}
        {savedOn && (
          <section className="card saved">
            <h2>Your export is saved on this device</h2>
            <p className="soft">
              Since {formatDate(Date.parse(savedOn))}. It opens by itself, also without a
              connection.
            </p>
            <div className="actions">
              <a className="plain" href="#year">
                Open it
              </a>
              <button type="button" className="plain" onClick={onDelete}>
                Delete it from this device
              </button>
            </div>
          </section>
        )}
        <h1>{savedOn || open ? "Open another Zepp export" : "Open your Zepp export"}</h1>
        <form onSubmit={submit}>
          <label className="drop">
            <b>{file ? file.name : "Choose the ZIP file"}</b>
            <span className="soft">{file ? "Choose another one" : "or drop it here"}</span>
            <input
              type="file"
              accept=".zip"
              required
              aria-label="ZIP file"
              onChange={(event) => setFile(event.target.files?.[0] ?? null)}
            />
          </label>
          {tooLarge && (
            <p role="alert">
              This file is larger than {config.max_upload_bytes / 2 ** 20} MB. A year of data takes
              a few megabytes, so it may be the wrong one.
            </p>
          )}
          <label className="field">
            ZIP password
            <input
              type="password"
              autoComplete="off"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
            <span className="hint">
              Zepp gives it to you with the file. Leave it empty if there is none.
            </span>
          </label>
          <HomeZone
            value={draft.home_zone}
            onChange={(zone) => setDraft({ ...draft, home_zone: zone })}
          />
          <FreeDays
            value={draft.free_weekdays}
            onChange={(days) => setDraft({ ...draft, free_weekdays: days })}
          />
          <AboutYou settings={draft} onChange={(part) => setDraft({ ...draft, ...part })} />
          {canKeep && (
            <div className="keep">
              <label>
                <input
                  type="checkbox"
                  aria-describedby="keep-hint"
                  checked={keep}
                  onChange={(event) => setKeep(event.target.checked)}
                />
                Keep it on this device
              </label>
              <p className="hint" id="keep-hint">
                Next time it opens by itself. Your sleep, heart rate, steps, workouts and these
                settings are saved in this browser, without the ZIP password and your Zepp profile.
                Whoever can unlock this device could see them, so do not use it on a shared one.
              </p>
            </div>
          )}
          <div className="actions">
            <button type="submit" className="primary" disabled={busy || tooLarge}>
              {busy ? "Reading your export…" : "Analyse the export"}
            </button>
          </div>
        </form>
      </div>
      <div className="promise">
        <h2>The file stays on this {inBrowser ? "device" : "computer"}</h2>
        <p>
          {inBrowser
            ? "The website delivers the app, then your browser does all the work."
            : "Strapsight runs here, not on a website."}{" "}
          It reads the file in memory and shows the report.{" "}
          {canKeep
            ? "Unless you choose to keep it, it is gone when you close the page."
            : "It keeps nothing: close the page and it is gone."}
        </p>
        <p>The file with your Zepp profile is never opened.</p>
        <p>
          {inBrowser
            ? "The page is not allowed to contact other websites. Once it is ready, you can switch off the internet and it works the same."
            : "No connection needed. You can switch off the internet and it works the same."}
        </p>
        {!open && !savedOn && (
          <p>
            <a href="#year">Look at the demo first</a>
          </p>
        )}
      </div>
    </div>
  );
}

function DemoPage() {
  return (
    <div className="wrap start">
      <div className="prose">
        <h1>Read your own export</h1>
        <p>
          This demo cannot receive files, by design: an export holds months of health data, and it
          should not leave your computer.
        </p>
        <p>
          Strapsight is meant to run on your computer. The{" "}
          <a href="https://github.com/RiccardoSturla/strapsight">project page</a> explains how to
          start it in private mode. This page then lets you choose the ZIP file that Zepp gives you.
        </p>
      </div>
      <div className="promise">
        <h2>What you need</h2>
        <p>An Amazfit Helio Strap and the export of your data from the Zepp app.</p>
        <p>
          At least two weeks of data. Some results need more, and each one says so when the data are
          not enough.
        </p>
      </div>
    </div>
  );
}
