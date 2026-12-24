import type { Answer, Backend } from "./backend";
import workerUrl from "./engine.worker.ts?worker&url";
import { shelf } from "./shelf";
import type { Preferences } from "./types";

export interface Question {
  id: number;
  /** Address of the folder with Python and its libraries. */
  engine: string;
  /** With settings the answer is a report. */
  settings?: string;
  /** Alone, it is condensed. With neither, the question is only whether Python has started. */
  archive?: ArrayBuffer;
  password?: string;
}

export interface Reply {
  id: number;
  /** JSON or a condensed archive from Python, or null if it could not run. */
  answer: string | Uint8Array | null;
}

const FAILED = "Python stopped unexpectedly. Close other apps or tabs, then try again.";

let worker: Worker | null = null;
let last = 0;
const waiting = new Map<number, (answer: Reply["answer"]) => void>();

function start(): Worker {
  // A worker made from a blob inherits the Content Security Policy of the page. Loaded from its
  // own address it would have none, and nothing would stop a library from contacting other sites
  const address = JSON.stringify(new URL(workerUrl, location.href).href);
  const blob = URL.createObjectURL(new Blob([`import ${address};`], { type: "text/javascript" }));
  const started = new Worker(blob, { type: "module" });
  started.addEventListener("message", ({ data }: MessageEvent<Reply>) => {
    waiting.get(data.id)?.(data.answer);
    waiting.delete(data.id);
    if (data.answer === null) stop();
  });
  started.addEventListener("error", stop);
  return started;
}

/** Give up on every question. The next one starts Python again. */
function stop() {
  worker?.terminate();
  worker = null;
  for (const reply of waiting.values()) reply(null);
  waiting.clear();
}

let copy: Promise<unknown> | null = null;

/** Keep the app on the device. Without a copy it still works, but needs a connection. */
async function keepCopy() {
  try {
    const registration = await navigator.serviceWorker.register("service-worker.js");
    const first = registration.active ? null : registration.installing;
    // Python then starts from the copy, and is not downloaded twice
    await new Promise<void>((resolve) => {
      const done = () => {
        if (!first || first.state === "activated" || first.state === "redundant") resolve();
      };
      first?.addEventListener("statechange", done);
      done();
    });
  } catch {
    // For example in a private window, or without enough space
  }
}

async function ask(question: Omit<Question, "id" | "engine">) {
  copy ??= keepCopy();
  await copy;
  worker ??= start();
  const id = ++last;
  const engine = new URL("engine/", document.baseURI).href;
  const reply = new Promise<Reply["answer"]>((resolve) => waiting.set(id, resolve));
  worker.postMessage({ ...question, id, engine }, question.archive ? [question.archive] : []);
  const answer = await reply;
  if (answer === null) throw new Error(FAILED);
  return answer;
}

async function analysis(question: Omit<Question, "id" | "engine">): Promise<Answer> {
  const answer = JSON.parse(String(await ask(question)));
  if ("detail" in answer) throw new Error(answer.detail);
  return answer;
}

/** The demo written by the build, or null if it was made with other settings. */
async function storedDemo(preferences: Preferences): Promise<Answer | null> {
  try {
    const response = await fetch(new URL("engine/demo.json", document.baseURI));
    const stored: { preferences: Preferences; report: Answer } = await response.json();
    const keys = Object.keys(stored.preferences) as (keyof Preferences)[];
    const same = (key: keyof Preferences) =>
      JSON.stringify(stored.preferences[key]) === JSON.stringify(preferences[key]);
    return keys.every(same) ? stored.report : null;
  } catch {
    return null; // Python can still make it
  }
}

/** Python in the browser: the export never leaves the device. */
export const browser: Backend = {
  inBrowser: true,
  config: async () => ({ mode: "private", max_upload_bytes: 50 * 2 ** 20 }),
  ready: () => ask({}),
  demo: async ({ home_zone: _, ...preferences }) =>
    (await storedDemo(preferences)) ?? analysis({ settings: JSON.stringify(preferences) }),
  analyse: async (settings, { file, password }) =>
    analysis({
      settings: JSON.stringify(settings),
      archive: await file.arrayBuffer(),
      password,
    }),
  shelf: {
    ...shelf,
    async condense({ file, password }) {
      const answer = await ask({ archive: await file.arrayBuffer(), password });
      if (typeof answer === "string") throw new Error(JSON.parse(answer).detail);
      return new File([answer as Uint8Array<ArrayBuffer>], "export.zip");
    },
  },
};
