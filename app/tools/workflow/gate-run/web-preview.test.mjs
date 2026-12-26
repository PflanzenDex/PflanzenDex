// US-QG-02 (issue 3309): the server of the browser tests sends the files of the build unpacked.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { get } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startPreview } from "./web-preview.mjs";

const answer = (port, path) =>
  new Promise((done, fail) => {
    const headers = { "accept-encoding": "gzip, br" };
    get({ host: "localhost", port, path, headers }, (response) => {
      let size = 0;
      response.on("data", (chunk) => (size += chunk.length));
      response.on("end", () => done({ encoding: response.headers["content-encoding"], size }));
    }).on("error", fail);
  });

test("US-QG-02 a file of the build arrives whole and unpacked, also when the browser accepts gzip", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "web-preview-test-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, "dist"));
  writeFileSync(join(root, "dist", "index.html"), "<!doctype html>");
  writeFileSync(join(root, "dist", "app.js"), "let a = 1;\n".repeat(2000));
  const server = await startPreview(0, { root, configFile: false, logLevel: "silent" });
  t.after(() => server.close());
  const { port } = server.httpServer.address();
  assert.deepEqual(await answer(port, "/app.js"), { encoding: undefined, size: 22_000 });
});
