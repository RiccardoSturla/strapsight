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

const NOT_SAVED =
  "The browser could not save the export. You can read the report now, but next time you will need the file again.";
const NOT_DELETED =
  "The browser could not delete the export. Delete the data of this site in the settings of the browser.";

/** What is on screen: always one report with the settings and the file it comes from. */
interface View {
  report: Report | NotCalculable;
  settings: Settings;
  /** Without a file, it is the demo. */
  source: Export | null;
}

/** An export that the browser keeps between visits, because somebody asked for it. */
interface Saved {
  source: Export;
  settings: Settings;
}

export function App({ backend }: { backend: Backend }) {
  const device = backend.inBrowser ? "device" : "computer";
  const [page, goTo] = usePage();
  const [config, setConfig] = useState<Config | null>(null);
  const [view, setView] = useState<View | null>(null);
  const [saved, setSaved] = useState<Saved | null>(null);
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
    async (settings: Settings, source: Export | null, quiet = false) => {
      const request = ++latest.current; // an older answer must not replace a newer one
      setBusy(!quiet);
      setProblem(null);
      try {
        const report = await (source ? backend.analyse(settings, source) : backend.demo(settings));
        if (request !== latest.current) return false;
        setView({ report, settings, source });
        if (source?.savedOn && backend.shelf) {
          const { file, savedOn } = source;
          try {
            await backend.shelf.write({ file, settings, report, savedOn });
            setSaved({ source, settings });
          } catch {
            setProblem(NOT_SAVED);
          }
        }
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
    async function open() {
      const kept = await backend.shelf?.read().catch(() => null);
      const answer = await backend.config();
      if (kept) {
        const { file, report, savedOn } = kept;
        const settings = { ...DEFAULTS, ...kept.settings };
        const source = { file, password: "", savedOn };
        setSaved({ source, settings });
        if (report) {
          setView({ report, settings, source });
          void load(settings, source, true); // the app may calculate better than last time
        }
      } else if (answer.mode === "private" && !location.hash) goTo("export");
      setConfig(answer);
    }
    open().catch((error: Error) => setProblem(error.message));
    backend.ready().then(
      () => setStarting(false),
      (error: Error) => {
        setStarting(false);
        setProblem(error.message);
      },
    );
  }, [backend, goTo, load]);

  // A report is only computed when somebody wants to see it
  const isReport = page !== "export" && page !== "methods";
  const needsReport = config !== null && isReport && view === null;
  useEffect(() => {
    if (needsReport) void load(saved?.settings ?? DEFAULTS, saved?.source ?? null);
  }, [needsReport, saved, load]);

  function close() {
    latest.current++;
    setBusy(false);
    setNight(null);
    setView(null);
    goTo("export");
  }

  async function remove() {
    if (isSaved) close();
    try {
      await backend.shelf?.remove();
      setSaved(null);
      setProblem(null);
    } catch {
      setProblem(NOT_DELETED);
    }
  }

  const source = view?.source ?? null;
  const settings = view?.settings ?? DEFAULTS;
  const isSaved = source !== null && source === saved?.source;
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
              {isSaved ? "Your export, saved on" : "Your export. It stays on"} this {device}.{" "}
              {isSaved ? (
                <a href="#export">Manage it</a>
              ) : (
                <button type="button" className="link" onClick={close}>
                  Close it
                </button>
              )}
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
            canKeep={backend.shelf !== undefined}
            savedOn={saved?.source.savedOn}
            onOpen={async (chosen, file, keep) => {
              let chosenSource = file;
              if (keep && backend.shelf)
                try {
                  const condensed = await backend.shelf.condense(file);
                  const savedOn = new Date().toISOString();
                  chosenSource = { file: condensed, password: "", savedOn };
                } catch (error) {
                  setProblem((error as Error).message);
                  return;
                }
              if (!(await load(chosen, chosenSource))) return;
              setNight(null);
              goTo("year");
            }}
            onDelete={remove}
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
