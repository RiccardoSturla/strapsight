import type { Config, NotCalculable, Preferences, Report } from "./types";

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

export const fetchDemo = (preferences: Preferences) =>
  request<Report | NotCalculable>("/api/demo", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(preferences),
  });
