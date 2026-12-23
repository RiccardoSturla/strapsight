import { useCallback, useEffect, useRef, useState } from "react";
import type { Backend } from "./backend";
import { type Export, ExportPage } from "./pages/ExportPage";
import { HeartPage } from "./pages/HeartPage";
import { MethodsPage } from "./pages/MethodsPage";
import { QualityPage } from "./pages/QualityPage";
import { SleepPage } from "./pages/SleepPage";
import { SettingsDialog } from "./SettingsDialog";
import type { Config, NotCalculable, Report, Settings } from "./types";

const PAGES = {
  sleep: "Sleep",
  heart: "Heart rate",
  quality: "Data quality",
  export: "Your export",
  methods: "Methods",
};
type Page = keyof typeof PAGES;

const DEFAULTS: Settings = {
  free_weekdays: [5, 6],
  holidays: [],
  sleep_target: 8,
  first_day: null,
  last_day: null,
  home_zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
};

const DEMO_NOTICE = "Demo with an invented person. No real data is used here.";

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
  const latest = useRef(0);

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
    setView(null);
    goTo("export");
  }

  const source = view?.source ?? null;
  const settings = view?.settings ?? DEFAULTS;
  return (
    <>
      <header className="wrap">
        <span className="brand">Strapsight</span>
        <nav aria-label="Pages">
          {(Object.keys(PAGES) as Page[]).map((key) => (
            <a key={key} href={`#${key}`} aria-current={key === page ? "page" : undefined}>
              {PAGES[key]}
            </a>
          ))}
        </nav>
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
            Getting Python ready. The first time this downloads about 25 MB.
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
            {page === "sleep" && <SleepPage report={view.report} free={settings} />}
            {page === "heart" && <HeartPage report={view.report} />}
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
              if (await load(chosen, file)) goTo("sleep");
            }}
          />
        )}
        {page === "methods" && <MethodsPage inBrowser={backend.inBrowser} />}
      </main>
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

const readPage = (): Page => {
  const name = location.hash.slice(1);
  return name in PAGES ? (name as Page) : "sleep";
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
