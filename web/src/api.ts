import type { Config, NotCalculable, Report, Settings } from "./types";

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

export const fetchConfig = () => request<Config>("/api/config");

type Answer = Report | NotCalculable;

export function fetchDemo({ home_zone: _, ...preferences }: Settings) {
  return request<Answer>("/api/demo", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(preferences),
  });
}

/** Send the export to Strapsight on this computer. It is sent again for every change of settings. */
export function analyse(settings: Settings, { file, password }: { file: File; password: string }) {
  const body = new FormData();
  body.set("file", file, "export.zip"); // the real name contains the user ID
  body.set("settings", JSON.stringify(settings));
  if (password) body.set("password", password);
  return request<Answer>("/api/analyses", { method: "POST", body });
}
