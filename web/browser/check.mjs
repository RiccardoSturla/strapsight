/** Use the built browser version in Chrome: `npm run check:browser`, after `build:browser`. */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";
import { chromium } from "playwright-core";

const DIST = join(import.meta.dirname, "..", "dist-browser");
const TYPES = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".mjs": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".wasm": "application/wasm",
  ".webmanifest": "application/manifest+json",
};

const listen = (handler) =>
  new Promise((resolve) => {
    const server = createServer(handler).listen(0, "127.0.0.1", () => resolve(server));
  });
const address = (server) => `http://localhost:${server.address().port}`;

/** A plain web host: no special headers, and the app in a folder. */
const served = [];
const host = await listen(async (request, response) => {
  const path = new URL(request.url, "http://localhost").pathname.replace(/^\/app\//, "");
  served.push(path);
  try {
    const content = await readFile(join(DIST, path || "index.html"));
    response.writeHead(200, { "Content-Type": TYPES[extname(path || ".html")] ?? "" }).end(content);
  } catch {
    response.writeHead(404).end();
  }
});
let received = 0;
const elsewhere = await listen((_, response) => {
  received++;
  response.writeHead(200, { "Access-Control-Allow-Origin": "*" }).end();
});

/** Numbers may differ in the last digits between a computer and WebAssembly. */
function same(actual, expected, path = "report") {
  if (typeof expected === "number" && typeof actual === "number") {
    const limit = 1e-9 * Math.max(1, Math.abs(expected));
    assert.ok(Math.abs(actual - expected) <= limit, `${path}: ${actual} is not ${expected}`);
  } else if (expected !== null && typeof expected === "object") {
    assert.deepEqual(Object.keys(actual), Object.keys(expected), path);
    for (const key of Object.keys(expected)) same(actual[key], expected[key], `${path}.${key}`);
  } else assert.equal(actual, expected, path);
}

const folder = mkdtempSync(join(tmpdir(), "strapsight-"));
// A profile of its own, because Chrome does not install apps from a private window
const context = await chromium.launchPersistentContext(join(folder, "profile"), {
  channel: "chrome",
  timezoneId: "Europe/Berlin",
});
try {
  execFileSync("uv", ["run", "python", join(import.meta.dirname, "expected.py"), folder]);
  await context.addInitScript(() => {
    window.answers = [];
    window.Worker = class extends Worker {
      constructor(...values) {
        super(...values);
        this.addEventListener("message", ({ data }) => window.answers.push(data.text));
      }
    };
  });
  const page = await context.newPage();
  const problems = [];
  page.on("pageerror", (error) => problems.push(String(error)));
  page.on("console", (message) => message.type() === "error" && problems.push(message.text()));
  const requests = [];
  page.on("request", (request) => requests.push(request));

  const home = `${address(host)}/app/`;
  await page.goto(home);
  const starting = page.getByText("Getting Python ready");
  await starting.waitFor();
  await starting.waitFor({ state: "detached" });
  const alert = page.getByRole("alert");
  assert.equal(await alert.count(), 0, "Python has started");
  requests.length = 0;

  const send = async (password) => {
    await page.getByLabel("ZIP file").setInputFiles(join(folder, "synthetic.zip"));
    await page.getByLabel("ZIP password").fill(password);
    await page.getByRole("button", { name: "Analyse the export" }).click();
  };
  await send("wrong");
  await alert.waitFor();
  assert.match(await alert.innerText(), /the password is wrong|password is missing or wrong/);
  await send("invented");
  await page.getByRole("heading", { name: "Your nights move later on free days" }).waitFor();
  const answer = await page.evaluate(() => window.answers.at(-1));
  same(JSON.parse(answer), JSON.parse(readFileSync(join(folder, "expected.json"), "utf-8")));
  console.log("The report is the same as outside the browser.");

  const sent = requests.filter((request) => request.method() !== "GET" || request.postData());
  assert.deepEqual(sent, [], "nothing is sent");
  assert.deepEqual(problems, []);

  const contact = (url) =>
    fetch(url).then(
      () => "sent",
      () => "blocked",
    );
  const [worker] = page.workers();
  assert.equal(await page.evaluate(contact, address(elsewhere)), "blocked");
  assert.equal(await worker.evaluate(contact, address(elsewhere)), "blocked");
  assert.equal(received, 0);
  console.log("Neither the page nor Python can contact another site.");

  const devtools = await context.newCDPSession(page);
  const { installabilityErrors } = await devtools.send("Page.getInstallabilityErrors");
  const reasons = installabilityErrors.map((error) => error.errorId);
  assert.deepEqual(reasons, [], "Chrome can install the app");
  assert.equal(served.filter((path) => path.endsWith(".wasm")).length, 1, "one download");

  host.close();
  host.closeAllConnections();
  await page.goto(`${home}#sleep`);
  await page.reload();
  await page.getByRole("tab", { name: /Sleep regularity/ }).waitFor();
  assert.match(await page.locator(".notice").innerText(), /invented person/);
  const reports = () => page.evaluate(() => window.answers.filter((text) => text !== "ready"));
  assert.deepEqual(await reports(), [], "the demo does not wait for Python");
  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByLabel("Sleep target").selectOption("7");
  await page.getByRole("button", { name: "Update the report" }).click();
  await page.waitForFunction(() => window.answers.some((text) => text !== "ready"));
  assert.equal(JSON.parse((await reports())[0]).sleep_debt.target, 7, "other settings do");
  console.log("The demo opens at once, and follows the settings.");
  console.log("The app can be installed, and opens without a connection.");
} finally {
  await context.close();
  host.close();
  elsewhere.close();
  rmSync(folder, { recursive: true });
}
