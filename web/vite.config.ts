import react from "@vitejs/plugin-react";
import type { Plugin } from "vite";
import { defineConfig } from "vitest/config";

/** The server sends this policy as a header. A plain web host cannot, so the page holds it. */
const policy: Plugin = {
  name: "content-security-policy",
  transformIndexHtml: () => [
    {
      tag: "meta",
      attrs: {
        "http-equiv": "Content-Security-Policy",
        content:
          "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; " +
          "object-src 'none'; base-uri 'none'; form-action 'self'",
      },
      injectTo: "head-prepend",
    },
    { tag: "meta", attrs: { name: "referrer", content: "no-referrer" }, injectTo: "head-prepend" },
  ],
};

export default defineConfig(({ mode }) => {
  const inBrowser = mode === "browser";
  return {
    plugins: [react(), ...(inBrowser ? [policy] : [])],
    // The browser version can be served from any folder of a website
    base: inBrowser ? "./" : "/",
    // Everything is a file of the app itself, as the Content Security Policy requires
    build: { assetsInlineLimit: 0, outDir: inBrowser ? "dist-browser" : "dist" },
    worker: { format: "es" },
    server: { proxy: { "/api": "http://127.0.0.1:8000" } },
    test: { environment: "jsdom", setupFiles: "src/setup.ts" },
  };
});
