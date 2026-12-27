// Tests for the seals of the hook records (US-QG-07, issue 2554, second round): the key, the MAC and the sealed text.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { KEY_FILE } from "./gate-names.mjs";
import { keyOf, macOf, MAC_SUFFIX, sealRead, sealWrite } from "./gate-seal.mjs";
import { namesRecord } from "./rules.mjs";

function folder(t) {
  const dir = mkdtempSync(join(tmpdir(), "gate-seal-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test("US-QG-07, issue 2554: the key is created once, with mode 0600, and read back the same", (t) => {
  const common = folder(t);
  const first = keyOf(common);
  assert.match(first, /^[0-9a-f]{64}$/);
  assert.equal(keyOf(common), first);
  assert.equal(statSync(join(common, KEY_FILE)).mode & 0o777, 0o600);
});

test("US-QG-07, issue 2554: the key file has the name of the hook records", () => {
  assert.equal(namesRecord(KEY_FILE), true, KEY_FILE);
});

test("US-QG-07, issue 2554: a sealed record reads back its text, and a record with a changed text or without its MAC reads as null", (t) => {
  const common = folder(t);
  const key = keyOf(common);
  const file = join(common, "record.json");
  const text = '{"a":1}\n';
  sealWrite(file, key, text);
  assert.equal(sealRead(file, key), text);
  writeFileSync(file, `${macOf(key, text)}\n{"a":2}\n`);
  assert.equal(sealRead(file, key), null, "a changed text");
  writeFileSync(file, `${macOf("b".repeat(64), text)}\n${text}`);
  assert.equal(sealRead(file, key), null, "a MAC of another key");
  writeFileSync(file, text);
  assert.equal(sealRead(file, key), null, "no MAC");
  assert.equal(sealRead(join(common, "missing.json"), key), null, "no record");
});

test("US-QG-07, issue 3342: a record of the old format, with its MAC beside it, still reads; unsigned it does not, and the next write replaces both files by one", (t) => {
  const common = folder(t);
  const key = keyOf(common);
  const file = join(common, "record.json");
  const sidecar = `${file}${MAC_SUFFIX}`;
  const text = '{"a":1}\n';
  writeFileSync(file, text);
  writeFileSync(sidecar, `${macOf("b".repeat(64), text)}\n`);
  assert.equal(sealRead(file, key), null, "a MAC of another key beside it");
  writeFileSync(sidecar, `${macOf(key, text)}\n`);
  assert.equal(sealRead(file, key), text);
  sealWrite(file, key, '{"a":2}\n');
  assert.equal(sealRead(file, key), '{"a":2}\n');
  assert.equal(existsSync(sidecar), false, "no MAC is left beside the record");
});

test("US-QG-07, issue 3342: readers beside two writers always see a whole signed record, and no temporary file stays", async (t) => {
  const common = folder(t);
  const key = keyOf(common);
  const file = join(common, "record.json");
  const text = (id, n) => `${JSON.stringify({ id, n, files: "x".repeat(20000) })}\n`;
  sealWrite(file, key, text("start", 0));
  const code = `
    import { sealWrite } from ${JSON.stringify(new URL("./gate-seal.mjs", import.meta.url).href)};
    const [file, key, id] = process.argv.slice(1);
    for (let n = 1; n <= 1500; n += 1)
      sealWrite(file, key, JSON.stringify({ id, n, files: "x".repeat(20000) }) + "\\n");
  `;
  const writers = ["a", "b"].map((id) =>
    spawn(process.execPath, ["--input-type=module", "-e", code, file, key, id], {
      stdio: ["ignore", "ignore", "inherit"],
    }),
  );
  let running = writers.length;
  const exits = writers.map(
    (child) =>
      new Promise((resolve) => {
        child.on("exit", (status) => {
          running -= 1;
          resolve(status);
        });
      }),
  );
  let unread = 0;
  const seen = new Set();
  while (running > 0) {
    for (let i = 0; i < 20; i += 1) {
      const read = sealRead(file, key);
      if (read === null) unread += 1;
      else seen.add(JSON.parse(read).n);
    }
    await new Promise((resolve) => setImmediate(resolve));
  }
  assert.deepEqual(await Promise.all(exits), [0, 0]);
  assert.ok(
    seen.size > 10,
    `the reads overlapped the writes (${seen.size} different records seen)`,
  );
  assert.equal(unread, 0, "reads that saw no signed record");
  assert.deepEqual(readdirSync(common).sort(), [KEY_FILE, "record.json"].sort());
});

test("US-QG-07, issue 2554: the MAC of a text is the HMAC-SHA256 of it under the key, and differs for a changed key", () => {
  assert.match(macOf("k", "text"), /^[0-9a-f]{64}$/);
  assert.notEqual(macOf("k", "text"), macOf("j", "text"));
  assert.notEqual(macOf("k", "text"), macOf("k", "text "));
});
