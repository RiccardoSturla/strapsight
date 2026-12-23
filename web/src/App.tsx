import { useCallback, useEffect, useRef, useState } from "react";
import { fetchDemo } from "./api";
import { SleepPage } from "./pages/SleepPage";
import { SettingsDialog } from "./SettingsDialog";
import type { NotCalculable, Report, Settings } from "./types";

const DEFAULTS: Settings = {
  free_weekdays: [5, 6],
  holidays: [],
  sleep_target: 8,
  first_day: null,
  last_day: null,
  home_zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
};

export function App() {
  const [settings, setSettings] = useState(DEFAULTS);
  const [report, setReport] = useState<Report | NotCalculable | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const latest = useRef(0);

  const load = useCallback(async (chosen: Settings) => {
    const request = ++latest.current; // an older answer must not replace a newer one
    setBusy(true);
    setProblem(null);
    try {
      const { home_zone: _, ...preferences } = chosen;
      const answer = await fetchDemo(preferences);
      if (request !== latest.current) return;
      setReport(answer);
      setSettings(chosen);
    } catch (error) {
      if (request === latest.current) setProblem((error as Error).message);
    } finally {
      if (request === latest.current) setBusy(false);
    }
  }, []);
  useEffect(() => void load(DEFAULTS), [load]);

  return (
    <>
      <header className="wrap">
        <span className="brand">Strapsight</span>
        <button type="button" className="plain" onClick={() => setEditing(true)}>
          Settings
        </button>
      </header>
      <div className="notice">
        <p className="wrap">Demo with an invented person. No real data is used here.</p>
      </div>
      <main aria-busy={busy}>
        {problem && (
          <p className="wrap problem" role="alert">
            {problem}
          </p>
        )}
        {busy && !report && <p className="wrap waiting">Reading a year of nights…</p>}
        {report?.status === "not_calculable" && (
          <div className="wrap waiting">
            <h1>No report for these settings</h1>
            <p>The reason: {report.reason}.</p>
          </div>
        )}
        {report?.status === "ok" && <SleepPage report={report} free={settings} />}
      </main>
      {editing && (
        <SettingsDialog
          settings={settings}
          withHomeZone={false}
          onClose={() => setEditing(false)}
          onSave={(chosen) => {
            setEditing(false);
            void load(chosen);
          }}
        />
      )}
    </>
  );
}
