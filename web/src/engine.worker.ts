/** Runs Python away from the page, which stays responsive during an analysis. */
import type { loadPyodide } from "pyodide";
import type { Question, Reply } from "./browser";

/** A Python function of `strapsight.api.browser`. Bytes come back as a proxy. */
type Call<Result> = (...values: unknown[]) => Result;
interface Python {
  answer: Call<string>;
  condense: Call<string | { toJs(): Uint8Array; destroy(): void }>;
}

const LIBRARIES = ["numpy", "pandas", "pydantic", "pycryptodome"];

let python: Promise<Python> | null = null;

async function start(engine: string): Promise<Python> {
  const pyodide = await import(/* @vite-ignore */ `${engine}pyodide.mjs`);
  const load = pyodide.loadPyodide as typeof loadPyodide;
  const [runtime, code] = await Promise.all([
    load({ indexURL: engine, packages: LIBRARIES }),
    fetch(`${engine}strapsight.zip`).then((response) => response.arrayBuffer()),
  ]);
  const folder = runtime.runPython("import site; site.getsitepackages()[0]");
  runtime.unpackArchive(code, "zip", { extractDir: folder });
  runtime.runPython(`
import sys, Crypto
# pyzipper asks for pycryptodomex, which is pycryptodome under another name
sys.modules["Cryptodome"] = Crypto
`);
  return {
    answer: runtime.runPython(`
from strapsight.api.browser import answer
lambda settings, archive, password: answer(settings, archive and archive.to_bytes(), password)
`),
    condense: runtime.runPython(`
from strapsight.api.browser import condense
lambda archive, password: condense(archive.to_bytes(), password)
`),
  };
}

/** The archive without what the analysis does not read. A problem comes as text. */
function condensed({ condense }: Python, archive: Uint8Array, password?: string) {
  const result = condense(archive, password);
  if (typeof result === "string") return result;
  const bytes = result.toJs();
  result.destroy();
  return bytes;
}

addEventListener("message", async ({ data }: MessageEvent<Question>) => {
  let answer: Reply["answer"] = null;
  try {
    python ??= start(data.engine);
    const ready = await python;
    const archive = data.archive && new Uint8Array(data.archive);
    if (data.settings) answer = ready.answer(data.settings, archive, data.password);
    else if (archive) answer = condensed(ready, archive, data.password);
    else answer = "ready";
  } catch {
    // The text of the error could quote the data, so the page only learns that it failed
  }
  postMessage({ id: data.id, answer } satisfies Reply);
});
