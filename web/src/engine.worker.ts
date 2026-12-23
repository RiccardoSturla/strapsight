/** Runs Python away from the page, which stays responsive during an analysis. */
import type { loadPyodide } from "pyodide";
import type { Question, Reply } from "./browser";

type Python = (settings: string, archive?: Uint8Array, password?: string) => string;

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
  return runtime.runPython(`
import sys, Crypto
# pyzipper asks for pycryptodomex, which is pycryptodome under another name
sys.modules["Cryptodome"] = Crypto
from strapsight.api.browser import answer
lambda settings, archive, password: answer(settings, archive and archive.to_bytes(), password)
`);
}

addEventListener("message", async ({ data }: MessageEvent<Question>) => {
  let text: string | null = null;
  try {
    python ??= start(data.engine);
    const answer = await python;
    text = data.settings
      ? answer(data.settings, data.archive && new Uint8Array(data.archive), data.password)
      : "ready";
  } catch {
    // The text of the error could quote the data, so the page only learns that it failed
  }
  postMessage({ id: data.id, text } satisfies Reply);
});
