import { useCallback, useEffect, useRef, useState } from "react";
import type { Backend } from "./backend";
import { BodyPage } from "./pages/BodyPage";
import { type Export, ExportPage } from "./pages/ExportPage";
import { HeartPage } from "./pages/HeartPage";
import { MethodsPage } from "./pages/MethodsPage";
import { NightPage } from "./pages/NightPage";
import { QualityPage } from "./pages/QualityPage";
import { RecapPage } from "./pages/RecapPage";
import { SleepPage } from "./pages/SleepPage";
import { YearPage } from "./pages/YearPage";
import { SettingsDialog } from "./SettingsDialog";
import type { Config, NotCalculable, Report, Settings } from "./types";

/** On a phone the main pages are at the bottom of the screen, within reach of the thumb. */
const MAIN = { year: "Year", night: "Night", body: "Body", recap: "Recap" };
const OTHER = { sleep: "Sleep", heart: "Heart rate", quality: "Data quality", methods: "Methods" };
const PAGES = { ...MAIN, export: "Your export", ...OTHER };
type Page = keyof typeof PAGES;

const DEFAULTS: Settings = {
  free_weekdays: [5, 6],
  holidays: [],
  sleep_target: 8,
  first_day: null,
  last_day: null,
  age: null,
  home_zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
};

const DEMO_NOTICE = "Demo: an invented person, no real data.";

/** What is on screen: always one report with the settings and the file it comes from. */
interface View {
  report: Report | NotCalculable;
  settings: Settings;
  /** The file lives only here, in the memory of the browser. Without one, it is the demo. */
  source: Export | null;
}

export function App({ backend }: { backend: Backend }) {
  const device = backend.inBrowser ? "device" : "computer";
  const [page, goTo] = usePage();
  const [config, setConfig] = useState<Config | null>(null);
  const [view, setView] = useState<View | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [starting, setStarting] = useState(backend.inBrowser);
  const [editing, setEditing] = useState(false);
  const [night, setNight] = useState<string | null>(null);
  const latest = useRef(0);
  // Every page has its own sky
  useEffect(() => {
    document.body.dataset.page = page;
  }, [page]);

  const load = useCallback(
    async (settings: Settings, source: Export | null) => {
      const request = ++latest.current; // an older answer must not replace a newer one
      setBusy(true);
      setProblem(null);
      try {
        const report = await (source ? backend.analyse(settings, source) : backend.demo(settings));
        if (request !== latest.current) return false;
        setView({ report, settings, source });
        return true;
      } catch (error) {
        if (request === latest.current) setProblem((error as Error).message);
        return false;
      } finally {
        if (request === latest.current) setBusy(false);
      }
    },
    [backend],
  );

  useEffect(() => {
    backend.config().then(
      (answer) => {
        setConfig(answer);
        if (answer.mode === "private" && !location.hash) goTo("export");
      },
      (error: Error) => setProblem(error.message),
    );
    backend.ready().then(
      () => setStarting(false),
      (error: Error) => {
        setStarting(false);
        setProblem(error.message);
      },
    );
  }, [backend, goTo]);

  // The demo is only computed when somebody wants to see it
  const isReport = page !== "export" && page !== "methods";
  const needsDemo = config !== null && isReport && view === null;
  useEffect(() => {
    if (needsDemo) void load(DEFAULTS, null);
  }, [needsDemo, load]);

  function forget() {
    latest.current++;
    setNight(null);
    setView(null);
    goTo("export");
  }

  const source = view?.source ?? null;
  const settings = view?.settings ?? DEFAULTS;
  return (
    <>
      <header className="wrap">
        <span className="brand">Strapsight</span>
        <Links label="Pages" pages={MAIN} current={page} />
        <a className="plain" href="#export" aria-current={page === "export" ? "page" : undefined}>
          Your export
        </a>
        <button
          type="button"
          className="plain"
          disabled={!view || !isReport}
          onClick={() => setEditing(true)}
        >
          Settings
        </button>
      </header>
      <div className="notice">
        <p className="wrap">
          {source ? (
            <>
              Your export. It stays on this {device}.{" "}
              <button type="button" className="link" onClick={forget}>
                Close it
              </button>
            </>
          ) : view || config?.mode !== "private" ? (
            DEMO_NOTICE
          ) : (
            `Private mode. Everything happens on this ${device}.`
          )}
        </p>
        {starting && (
          <p className="wrap" role="status">
            Getting Python ready, about 25 MB the first time.
          </p>
        )}
      </div>
      <main aria-busy={busy}>
        {problem && (
          <p className="wrap problem" role="alert">
            {problem}
          </p>
        )}
        {isReport && !view && busy && <p className="wrap waiting">Reading a year of nights…</p>}
        {isReport && view?.report.status === "not_calculable" && (
          <div className="wrap waiting">
            <h1>No report for these settings</h1>
            <p>The reason: {view.report.reason}.</p>
          </div>
        )}
        {view?.report.status === "ok" && (
          <>
            {page === "year" && (
              <YearPage
                report={view.report}
                free={settings}
                onNight={(date) => {
                  setNight(date);
                  goTo("night");
                  window.scrollTo(0, 0);
                }}
              />
            )}
            {page === "night" && <NightPage report={view.report} date={night} onDate={setNight} />}
            {page === "sleep" && <SleepPage report={view.report} free={settings} />}
            {page === "heart" && <HeartPage report={view.report} />}
            {page === "body" && <BodyPage report={view.report} onAge={() => setEditing(true)} />}
            {page === "recap" && <RecapPage report={view.report} />}
            {page === "quality" && <QualityPage report={view.report} />}
          </>
        )}
        {page === "export" && config && (
          <ExportPage
            config={config}
            inBrowser={backend.inBrowser}
            settings={settings}
            open={source !== null}
            onOpen={async (chosen, file) => {
              if (!(await load(chosen, file))) return;
              setNight(null);
              goTo("year");
            }}
          />
        )}
        {page === "methods" && <MethodsPage inBrowser={backend.inBrowser} />}
      </main>
      <footer className="wrap">
        <Links label="More" pages={OTHER} current={page} />
      </footer>
      {editing && (
        <SettingsDialog
          settings={settings}
          withHomeZone={source !== null}
          onClose={() => setEditing(false)}
          onSave={(chosen) => {
            setEditing(false);
            void load(chosen, source);
          }}
        />
      )}
    </>
  );
}

function Links(props: { label: string; pages: Record<string, string>; current: Page }) {
  return (
    <nav aria-label={props.label}>
      {Object.entries(props.pages).map(([key, name]) => (
        <a key={key} href={`#${key}`} aria-current={key === props.current ? "page" : undefined}>
          {name}
        </a>
      ))}
    </nav>
  );
}

const readPage = (): Page => {
  const name = location.hash.slice(1);
  return name in PAGES ? (name as Page) : "year";
};

/** The page is in the address, so that the back button and bookmarks work. */
function usePage() {
  const [page, setPage] = useState(readPage);
  useEffect(() => {
    const follow = () => {
      setPage(readPage());
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", follow);
    return () => window.removeEventListener("hashchange", follow);
  }, []);
  const goTo = useCallback((next: Page) => {
    location.hash = next;
    setPage(next);
  }, []);
  return [page, goTo] as const;
}
