// Gate QG-U5 / FR-QG-09 (US-QS-07): runs every story of the component catalog in a real browser, in light and
// dark at 360 px width, and checks axe (serious/critical), 44x44 px targets (DS-15), a visible focus indicator
// on Tab (DS-37) and Esc plus focus return of overlays (DS-40). jsdom cannot measure any of this.
// Usage: node tools/check/code/conformance/check-conformance.mjs [--report]   (--report prints the findings but exits 0)
// The catalog is built to a temporary directory and served from there; no database or API is needed.
import AxeBuilder from "@axe-core/playwright";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import {
  INTERACTIVE,
  overlayResults,
  probeTargets,
  recordStoryRender,
  settleStyles,
  storyUrl,
  tabThrough,
  waitForRender,
} from "./conformance-probes.mjs";
import {
  axeFindings,
  focusFindings,
  overlayFindings,
  parseAllowlist,
  playFindings,
  targetFindings,
} from "./conformance-rules.mjs";
import { parseShard, storyJobs } from "./conformance-shard.mjs";
import { isEntryPoint } from "../../shared/entry-point.mjs";

const appRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const allowlistFile = path.join(appRoot, "config/gates/conformance-allowlist.json");
const FIXTURE_PREFIX = "conformance-fixture-";
const where = ({ story, scheme }) => `QG-U5 ${story} (${scheme})`;
const SCHEMES = ["light", "dark"];
const VIEWPORT = { width: 360, height: 640 };
const CONTEXT = { viewport: VIEWPORT, locale: "de-DE", reducedMotion: "reduce" };
// Stories run on this many pages at once, each in its own browser context. Measured (issue 1120): on the 4-vCPU CI
// runner 8 pages take 94-102 s instead of ~290 s for one; the raw results are identical for 1, 4, 8 and 12 pages.
const PAGES = Number(process.env.CONFORMANCE_PAGES ?? 8);

export function serve(root) {
  const types = {
    ".html": "text/html",
    ".js": "text/javascript",
    ".css": "text/css",
    ".json": "application/json",
    ".svg": "image/svg+xml",
  };
  const server = http.createServer((req, res) => {
    const rel = decodeURIComponent(new URL(req.url, "http://x").pathname);
    const file = path.join(root, rel === "/" ? "index.html" : rel);
    if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((resolve) =>
    server.listen(0, "127.0.0.1", () =>
      resolve({ server, url: `http://127.0.0.1:${server.address().port}` }),
    ),
  );
}

export function buildCatalog(outDir, fixtures) {
  const r = spawnSync(
    "pnpm",
    ["--filter", "@pflanzendex/web", "exec", "storybook", "build", "-o", outDir, "--quiet"],
    {
      cwd: appRoot,
      env: { ...process.env, ...(fixtures ? { CONFORMANCE_FIXTURES: "1" } : {}) },
      encoding: "utf8",
    },
  );
  if (r.status !== 0) throw new Error(`storybook build failed:\n${r.stdout}\n${r.stderr}`);
}

// A story can still be loading after Storybook marks it rendered: the open sheet of ui-sheet--open appears about
// 380 ms later. Probing earlier checked the story without its overlay and raced its focus trap (issue 1131).
export async function waitForStory(page) {
  await page.waitForLoadState("networkidle");
}

// QG-U9: axe starts only after the colour scheme and its transitions have settled (see settleStyles).
export async function settleBeforeAxe(page) {
  const unsettled = await page.evaluate(settleStyles);
  if (unsettled > 0)
    throw new Error(`QG-U9: ${unsettled} animation(s) still running after the wait`);
}

async function checkStory({ page, baseUrl, allowlist }, id, scheme) {
  const ctx = { story: id, scheme };
  await page.goto(storyUrl(baseUrl, id, scheme));
  await page.waitForSelector("body.sb-show-main, body.sb-show-errordisplay", {
    state: "attached",
    timeout: 15000,
  });
  // P-B (US-QS-15, issue 2432): the probes start after the play function has finished; a play that threw fails by name.
  const { rendered, playErrors } = await waitForRender(page);
  if (playErrors.length > 0) return playFindings(ctx, playErrors);
  if (await page.locator("body.sb-show-errordisplay").count())
    return [`${where(ctx)}: the story failed to render`];
  if (!rendered) return [`${where(ctx)}: the story did not finish rendering or playing`];
  await waitForStory(page);
  await page.evaluate(() => document.fonts.ready);
  await settleBeforeAxe(page);

  // Stories with autoFocus or an open overlay start with focus inside; measure the unfocused style first, after the
  // focus ring has faded out (issue 1122).
  await page.evaluate(
    () => document.activeElement instanceof HTMLElement && document.activeElement.blur(),
  );
  await page.evaluate(settleStyles);
  const targets = await page.evaluate(probeTargets, INTERACTIVE);
  const axe = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();

  // DS-37: a control that Tab reached must look different focused than unfocused.
  const reached = await tabThrough(page, targets.length);
  const focused = [...reached].map(([index, after]) => ({
    selector: targets[index].selector,
    before: targets[index].style,
    after,
  }));
  await page.evaluate(
    () => document.activeElement instanceof HTMLElement && document.activeElement.blur(),
  );

  const overlays = await overlayResults(page);
  return [
    ...targetFindings(ctx, targets),
    ...axeFindings(ctx, axe.violations, allowlist),
    ...focusFindings(ctx, focused),
    ...overlayFindings(ctx, overlays),
  ];
}

/** Builds the catalog, runs all stories (CONFORMANCE_SHARD=i/n: one part) in light and dark, returns the findings (empty = conformant). */
export async function runConformance({ outDir, fixtures = false } = {}) {
  const shard = fixtures ? null : parseShard(process.env.CONFORMANCE_SHARD);
  const dir = outDir ?? fs.mkdtempSync(path.join(os.tmpdir(), "conformance-"));
  const allowlist = parseAllowlist(fs.readFileSync(allowlistFile, "utf8"));
  buildCatalog(dir, fixtures);
  const index = JSON.parse(fs.readFileSync(path.join(dir, "index.json"), "utf8"));
  const ids = Object.values(index.entries)
    .filter((e) => e.type === "story")
    .map((e) => e.id)
    .filter((id) => id.startsWith(FIXTURE_PREFIX) === fixtures);
  const { server, url } = await serve(dir);
  const browser = await chromium.launch();
  try {
    // One queue of (story, scheme) jobs; each page takes the next. Results keep the queue order, so the report reads
    // the same for any number of pages.
    const jobs = storyJobs(ids, SCHEMES, shard);
    const results = [];
    let next = 0;
    const worker = async () => {
      const page = await (await browser.newContext(CONTEXT)).newPage();
      await page.addInitScript(recordStoryRender);
      for (let i = next++; i < jobs.length; i = next++)
        results[i] = await checkStory({ page, baseUrl: url, allowlist }, ...jobs[i]);
    };
    await Promise.all(Array.from({ length: Math.max(1, PAGES) }, worker));
    const part = shard ? ` (part ${shard.index} of ${shard.total})` : "";
    console.log(`QG-U5 conformance: ${results.length} story runs checked${part}`);
    return results.flat();
  } finally {
    await browser.close();
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

async function main() {
  const report = process.argv.includes("--report");
  const findings = await runConformance();
  if (findings.length === 0) {
    console.log("QG-U5 conformance: ok");
    return;
  }
  console.error(findings.join("\n"));
  console.error(
    `\nQG-U5 conformance: ${findings.length} finding(s)${report ? " (report only)" : ""}`,
  );
  if (!report) process.exit(1);
}

if (isEntryPoint(import.meta.url)) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
