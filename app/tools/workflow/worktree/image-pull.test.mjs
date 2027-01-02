// US-QG-01, US-QG-02 (issue 2896): the image pulls of CI. The mirror comes first and falls back to the original; a pull has its
// own timeout and one retry; a second failure names the image pull. A fake docker answers by files in its folder.
import assert from "node:assert/strict";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, test } from "node:test";
import {
  ensureImageOnce,
  fetchImage,
  keycloakComposeArgs,
  mirrorRef,
  mirrorTarget,
  parseImage,
  pinnedImages,
  pullTimeoutS,
} from "./image-pull.mjs";

const ORIGIN = "mcr.microsoft.com/playwright:v1.2.3-noble";
const MIRROR = "ghcr.io/pflanzendex";
const DIGEST = `sha256:${"a".repeat(64)}`;

// `pull <ref>`: a file `<dir>/fail-<n>` (the n-th pull of this ref, counted from 1) with the text "exit" or "hang" decides;
// "fail-all" fails every pull of a ref that contains the text of the file. `image inspect`: present when `<dir>/present` exists.
const FAKE_DOCKER = `#!/bin/sh
echo "$*" >> "$FAKE_DIR/log"
case "$1" in
  image) [ -e "$FAKE_DIR/present" ] && exit 0; exit 1 ;;
  tag) exit 0 ;;
  pull)
    if [ -e "$FAKE_DIR/fail-all" ] && case "$2" in *"$(cat "$FAKE_DIR/fail-all")"*) true ;; *) false ;; esac; then
      exit 1
    fi
    echo "x" >> "$FAKE_DIR/count-$(echo "$2" | tr '/:@' '___')"
    n=$(wc -l < "$FAKE_DIR/count-$(echo "$2" | tr '/:@' '___')")
    if [ -e "$FAKE_DIR/hang-$n" ]; then sleep 30; fi
    exit 0 ;;
esac
exit 0
`;

const dirs = [];
after(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});

function sandbox() {
  const dir = mkdtempSync(join(tmpdir(), "image-pull-"));
  dirs.push(dir);
  mkdirSync(join(dir, "bin"));
  writeFileSync(join(dir, "bin", "docker"), FAKE_DOCKER);
  chmodSync(join(dir, "bin", "docker"), 0o755);
  process.env["FAKE_DIR"] = dir;
  const messages = [];
  const calls = () =>
    existsSync(join(dir, "log")) ? readFileSync(join(dir, "log"), "utf8").trim().split("\n") : [];
  return { dir, docker: join(dir, "bin", "docker"), log: (m) => messages.push(m), messages, calls };
}

describe("US-QG-01 image references", () => {
  test("a tag and a digest reference are split, and the mirror keeps the digest", () => {
    assert.deepEqual(parseImage(ORIGIN), {
      repo: "mcr.microsoft.com/playwright",
      name: "playwright",
      tag: "v1.2.3-noble",
      digest: undefined,
    });
    const kc = `quay.io/keycloak/keycloak:26.8.4@${DIGEST}`;
    assert.equal(mirrorRef(kc, MIRROR), `${MIRROR}/keycloak@${DIGEST}`);
    assert.equal(mirrorTarget(kc, MIRROR), `${MIRROR}/keycloak:26.8.4`);
    assert.equal(mirrorRef(ORIGIN, MIRROR), `${MIRROR}/playwright:v1.2.3-noble`);
  });

  test("US-QG-02 the pinned images are read from the pin files", () => {
    const pins = pinnedImages();
    assert.match(pins.playwright, /^mcr\.microsoft\.com\/playwright:v\d+\.\d+\.\d+-noble$/);
    assert.match(pins.keycloak, /^quay\.io\/keycloak\/keycloak:[\d.]+@sha256:[0-9a-f]{64}$/);
    assert.match(pins.postgres, /^postgres:[\d.]+-alpine[\d.]+@sha256:[0-9a-f]{64}$/);
    assert.match(pins.minio, /^cgr\.dev\/chainguard\/minio:latest@sha256:[0-9a-f]{64}$/);
  });

  test("US-QG-01 the pin of the workspace is the installed Playwright (the early pull runs before the install)", async () => {
    const { installedVersion, pinnedImage } =
      await import("./dev-servers.gate-browser.container.mjs");
    let installed;
    try {
      installed = installedVersion();
    } catch {
      return; // no node_modules in this checkout
    }
    assert.equal(pinnedImages().playwright, pinnedImage(installed));
  });

  test("the timeout must be a whole number of seconds", () => {
    assert.equal(pullTimeoutS({}), 240);
    assert.equal(pullTimeoutS({ GATE_IMAGE_PULL_TIMEOUT_S: "5" }), 5);
    assert.throws(() => pullTimeoutS({ GATE_IMAGE_PULL_TIMEOUT_S: "abc" }), /whole number/);
  });
});

describe("US-QG-01 fetchImage", () => {
  test("a present image is not pulled", () => {
    const sb = sandbox();
    writeFileSync(join(sb.dir, "present"), "");
    assert.equal(fetchImage(sb.docker, ORIGIN, {}, sb.log), "present");
    assert.ok(!sb.calls().some((c) => c.startsWith("pull ")));
  });

  test("without a mirror the original is pulled once, as before", () => {
    const sb = sandbox();
    assert.equal(fetchImage(sb.docker, ORIGIN, {}, sb.log), "origin");
    assert.deepEqual(
      sb.calls().filter((c) => c.startsWith("pull ")),
      [`pull ${ORIGIN}`],
    );
  });

  test("with a mirror the mirror is pulled and tagged as the original", () => {
    const sb = sandbox();
    const env = { GATE_IMAGE_MIRROR: MIRROR };
    assert.equal(fetchImage(sb.docker, ORIGIN, env, sb.log), "mirror");
    const calls = sb.calls();
    assert.ok(calls.includes(`pull ${MIRROR}/playwright:v1.2.3-noble`));
    assert.ok(calls.includes(`tag ${MIRROR}/playwright:v1.2.3-noble ${ORIGIN}`));
    assert.ok(!calls.includes(`pull ${ORIGIN}`), "the original is not pulled");
  });

  test("a missing mirror falls back to the original", () => {
    const sb = sandbox();
    writeFileSync(join(sb.dir, "fail-all"), "ghcr.io");
    const env = { GATE_IMAGE_MIRROR: MIRROR };
    assert.equal(fetchImage(sb.docker, ORIGIN, env, sb.log), "origin");
    assert.ok(sb.calls().includes(`pull ${ORIGIN}`));
    assert.ok(sb.messages.some((m) => m.includes("falling back")));
  });

  test("a pull that hangs ends at its timeout and is tried once more", () => {
    const sb = sandbox();
    writeFileSync(join(sb.dir, "hang-1"), "");
    const env = { GATE_IMAGE_PULL_TIMEOUT_S: "1" };
    assert.equal(fetchImage(sb.docker, ORIGIN, env, sb.log), "origin");
    assert.equal(sb.calls().filter((c) => c === `pull ${ORIGIN}`).length, 2);
    assert.ok(
      sb.messages.some((m) => m.includes("attempt 1 of 2") && m.includes("no end after 1 s")),
    );
  });

  test("a second failure names the image pull", () => {
    const sb = sandbox();
    writeFileSync(join(sb.dir, "fail-all"), "playwright");
    assert.throws(
      () => fetchImage(sb.docker, ORIGIN, {}, sb.log),
      (e) => /^image pull failed: mcr\.microsoft\.com\/playwright/.test(e.message),
    );
    assert.equal(sb.calls().filter((c) => c === `pull ${ORIGIN}`).length, 2);
  });
});

describe("US-QG-01 ensureImageOnce", () => {
  test("a failed pull leaves a marker, and the next call fails at once without a second pull", () => {
    const sb = sandbox();
    writeFileSync(join(sb.dir, "fail-all"), "playwright");
    const env = { GATE_IMAGE_FAILED_FILE: join(sb.dir, "failed") };
    assert.throws(() => ensureImageOnce(sb.docker, ORIGIN, env, sb.log), /image pull failed/);
    const pulls = sb.calls().filter((c) => c.startsWith("pull ")).length;
    assert.throws(
      () => ensureImageOnce(sb.docker, ORIGIN, env, sb.log),
      /image pull failed earlier in the background/,
    );
    assert.equal(sb.calls().filter((c) => c.startsWith("pull ")).length, pulls);
  });

  test("a marker never hides an image that is present", () => {
    const sb = sandbox();
    const marker = join(sb.dir, "failed");
    writeFileSync(marker, "old\n");
    writeFileSync(join(sb.dir, "present"), "");
    assert.equal(
      ensureImageOnce(sb.docker, ORIGIN, { GATE_IMAGE_FAILED_FILE: marker }, sb.log),
      "present",
    );
  });
});

describe("US-QG-01 keycloakComposeArgs", () => {
  test("without a mirror compose is left alone", () => {
    const sb = sandbox();
    assert.deepEqual(keycloakComposeArgs(sb.docker, {}, sb.log), []);
    assert.equal(sb.calls().length, 0);
  });

  test("with a mirror compose gets an override with the mirror image by digest", () => {
    const sb = sandbox();
    const args = keycloakComposeArgs(sb.docker, { GATE_IMAGE_MIRROR: MIRROR }, sb.log);
    assert.equal(args[0], "-f");
    assert.match(
      readFileSync(args[1], "utf8"),
      /image: ghcr\.io\/pflanzendex\/keycloak@sha256:[0-9a-f]{64}/,
    );
  });

  test("a failed mirror falls back to the original without an override", () => {
    const sb = sandbox();
    writeFileSync(join(sb.dir, "fail-all"), "ghcr.io");
    assert.deepEqual(keycloakComposeArgs(sb.docker, { GATE_IMAGE_MIRROR: MIRROR }, sb.log), []);
    assert.ok(sb.calls().some((c) => c.startsWith("pull quay.io/keycloak/keycloak:")));
  });
});
