import type { Answer, Backend } from "./backend";
import type { Config } from "./types";

/** The answer of the server, or an error whose message can be shown as it is. */
async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, init);
  } catch {
    throw new Error("Strapsight does not answer. Check that it is still running.");
  }
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new Error(body?.detail ?? "The analysis failed unexpectedly.");
  return body as T;
}

/** The Python server, on this computer or online for the demo. */
export const server: Backend = {
  inBrowser: false,
  config: () => request<Config>("/api/config"),
  ready: async () => {},

  demo: ({ home_zone: _, ...preferences }) =>
    request<Answer>("/api/demo", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(preferences),
    }),

  /** Send the export to Strapsight on this computer, again for every change of settings. */
  analyse(settings, { file, password }) {
    const body = new FormData();
    body.set("file", file, "export.zip"); // the real name contains the user ID
    body.set("settings", JSON.stringify(settings));
    if (password) body.set("password", password);
    return request<Answer>("/api/analyses", { method: "POST", body });
  },
};
