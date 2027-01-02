// The image pulls of CI (US-QG-01, US-QG-02, issue 2896): the pinned Playwright image of the UI gates and the pinned Keycloak.
// A pull of a registry that is slow takes 1250 s instead of 24 s (run 49353667928), so every pull here has its own timeout and
// one retry, and a failure names the image pull instead of a job timeout. In CI a mirror in GHCR (GATE_IMAGE_MIRROR, filled by
// the workflow mirror-images.yml with `docker buildx imagetools create`, so the digest stays the same) is tried first and the
// original registry is the fallback. Locally GATE_IMAGE_MIRROR is unset and nothing changes: one `docker pull` of the original.
//   node image-pull.mjs list <mirror>   prints "<source> <mirror target>" per pinned image (the input of mirror-images.yml)
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { isEntryPoint } from "../../check/shared/entry-point.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const appRoot = resolve(here, "../../..");
const DEFAULT_TIMEOUT_S = 240;

/** `repo[:tag][@digest]` of a reference: the last path segment is the name in the mirror. */
export function parseImage(image) {
  const at = image.indexOf("@");
  const digest = at >= 0 ? image.slice(at + 1) : undefined;
  const base = at >= 0 ? image.slice(0, at) : image;
  const slash = base.lastIndexOf("/");
  const colon = base.lastIndexOf(":");
  const tag = colon > slash ? base.slice(colon + 1) : undefined;
  const repo = colon > slash ? base.slice(0, colon) : base;
  return { repo, name: repo.slice(repo.lastIndexOf("/") + 1), tag, digest };
}

/** The mirror reference of an image: the digest when it has one (the same bytes), else the tag. */
export function mirrorRef(image, mirror) {
  const { name, tag, digest } = parseImage(image);
  return digest ? `${mirror}/${name}@${digest}` : `${mirror}/${name}:${tag ?? "latest"}`;
}

/** The mirror tag a source is copied to: digest images keep their tag, so the copy has a readable name. */
export function mirrorTarget(image, mirror) {
  const { name, tag } = parseImage(image);
  return `${mirror}/${name}:${tag ?? "latest"}`;
}

/** GATE_IMAGE_MIRROR: the registry path of the mirror (for example ghcr.io/pflanzendex), empty or unset: no mirror. */
export function mirrorOf(env) {
  const raw = (env["GATE_IMAGE_MIRROR"] ?? "").trim().replace(/\/+$/, "");
  return raw === "" ? undefined : raw;
}

/** GATE_IMAGE_PULL_TIMEOUT_S: whole seconds one pull attempt may take (default 240). */
export function pullTimeoutS(env) {
  const raw = env["GATE_IMAGE_PULL_TIMEOUT_S"] ?? String(DEFAULT_TIMEOUT_S);
  if (!/^\d+$/.test(raw) || Number(raw) < 1)
    throw new Error(`GATE_IMAGE_PULL_TIMEOUT_S must be a whole number of seconds, got '${raw}'`);
  return Number(raw);
}

// One `docker pull` with a timeout: { ok: true } or { ok: false, reason }.
function pullOnce(docker, ref, timeoutS) {
  const run = spawnSync(docker, ["pull", ref], {
    stdio: "inherit",
    timeout: timeoutS * 1000,
    killSignal: "SIGKILL",
  });
  if (run.status === 0) return { ok: true };
  if (run.error?.code === "ETIMEDOUT") return { ok: false, reason: `no end after ${timeoutS} s` };
  return { ok: false, reason: run.error?.message ?? `docker pull exited with ${run.status}` };
}

const isPresent = (docker, ref) =>
  spawnSync(docker, ["image", "inspect", ref], { stdio: "ignore" }).status === 0;

/**
 * The image is present, or it is pulled: the mirror first (one attempt, when GATE_IMAGE_MIRROR is set; tagged as `image`
 * afterwards), then the original (two attempts: one retry). Every attempt has its own timeout. A failure throws an error that
 * names the image pull. Gives where the image came from ("present", "mirror" or "origin").
 */
export function fetchImage(docker, image, env = process.env, log = console.error) {
  if (isPresent(docker, image)) return "present";
  const timeoutS = pullTimeoutS(env);
  const mirror = mirrorOf(env);
  const began = Date.now();
  const seconds = () => Math.round((Date.now() - began) / 1000);
  if (mirror) {
    const ref = mirrorRef(image, mirror);
    const got = pullOnce(docker, ref, timeoutS);
    const tagged = got.ok && spawnSync(docker, ["tag", ref, image]).status === 0;
    if (tagged) {
      log(`image pull: ${image} from the mirror ${ref} in ${seconds()} s`);
      return "mirror";
    }
    log(
      `image pull: the mirror ${ref} failed (${got.ok ? "tag failed" : got.reason}), falling back to ${image}`,
    );
  }
  const reasons = [];
  for (let attempt = 1; attempt <= 2; attempt++) {
    const got = pullOnce(docker, image, timeoutS);
    if (got.ok) {
      log(`image pull: ${image} in ${seconds()} s${attempt > 1 ? " (second attempt)" : ""}`);
      return "origin";
    }
    reasons.push(got.reason);
    log(`image pull: attempt ${attempt} of 2 for ${image} failed: ${got.reason}`);
  }
  throw new Error(`image pull failed: ${image} (${reasons.join("; ")})`);
}

/** The file that tells a later `make gate-browser-image` that the background pull failed (CI only; GATE_IMAGE_FAILED_FILE). */
export function failedMarker(env) {
  if (env["GATE_IMAGE_FAILED_FILE"]) return env["GATE_IMAGE_FAILED_FILE"];
  return env["CI"] && env["RUNNER_TEMP"]
    ? join(env["RUNNER_TEMP"], "pflanzendex-gate-image-pull.failed")
    : undefined;
}

/** `fetchImage` for `make gate-browser-image`: a failure is remembered, so the wait after a failed background pull is not a second pull. */
export function ensureImageOnce(docker, image, env = process.env, log = console.error) {
  const marker = failedMarker(env);
  if (marker && existsSync(marker) && !isPresent(docker, image))
    throw new Error(
      `image pull failed earlier in the background: ${readFileSync(marker, "utf8").trim()}`,
    );
  try {
    return fetchImage(docker, image, env, log);
  } catch (error) {
    if (marker) writeFileSync(marker, `${error.message}\n`);
    throw error;
  }
}

/**
 * The pinned images, read from the files that pin them: Playwright from the workspace catalog, Keycloak from the dev compose
 * file, Postgres from the deploy compose file (issue 3380), MinIO from the storage compose file (issue 1630).
 */
export function pinnedImages(root = appRoot) {
  const workspace = readFileSync(join(root, "pnpm-workspace.yaml"), "utf8");
  const version = /^\s+playwright:\s*"?([\d.]+)"?\s*$/m.exec(workspace)?.[1];
  const compose = readFileSync(join(root, "config/dev/compose.yaml"), "utf8");
  const keycloak = /^\s+image:\s*(quay\.io\/keycloak\/keycloak:\S+@sha256:[0-9a-f]{64})\s*$/m.exec(
    compose,
  )?.[1];
  const deploy = readFileSync(join(root, "config/deploy/docker-compose.yml"), "utf8");
  const postgres = /^\s+image:\s*(postgres:\S+@sha256:[0-9a-f]{64})\s*$/m.exec(deploy)?.[1];
  const storage = readFileSync(join(root, "config/dev/storage.compose.yaml"), "utf8");
  const minio = /^\s+image:\s*(cgr\.dev\/\S+\/minio:\S+@sha256:[0-9a-f]{64})\s*$/m.exec(
    storage,
  )?.[1];
  if (!version || !keycloak || !postgres || !minio)
    throw new Error("image pull: the Playwright, Keycloak, Postgres or MinIO pin was not found");
  const playwright = `mcr.microsoft.com/playwright:v${version}-noble`;
  return { playwright, keycloak, postgres, minio };
}

/**
 * An image that is pinned by its digest, ready to run: gives the reference that is present now. The mirror comes first (one
 * attempt, by the same digest; a digest reference cannot be tagged as the original), then the original with timeout and retry.
 */
export function pulledRef(docker, image, env = process.env, log = console.error) {
  const mirror = mirrorOf(env);
  if (mirror) {
    const ref = mirrorRef(image, mirror);
    const got = isPresent(docker, ref) ? { ok: true } : pullOnce(docker, ref, pullTimeoutS(env));
    if (got.ok) {
      log(`image pull: ${image} from the mirror ${ref}`);
      return ref;
    }
    log(`image pull: the mirror ${ref} failed (${got.reason}), falling back to ${image}`);
  }
  fetchImage(docker, image, { ...env, GATE_IMAGE_MIRROR: "" }, log);
  return image;
}

/**
 * Keycloak: with a mirror, a compose override names the image of the mirror; without one (or when the mirror fails), compose
 * keeps its own image. Gives the extra compose arguments (`-f <override>`), empty for the original.
 */
export function keycloakComposeArgs(docker, env = process.env, log = console.error) {
  if (!mirrorOf(env)) return [];
  const { keycloak } = pinnedImages();
  const ref = pulledRef(docker, keycloak, env, log);
  if (ref === keycloak) return [];
  const file = join(mkdtempSync(join(tmpdir(), "keycloak-mirror-")), "compose.mirror.yaml");
  writeFileSync(file, `services:\n  keycloak:\n    image: ${ref}\n`);
  return ["-f", file];
}

if (isEntryPoint(import.meta.url)) {
  if (process.argv[2] === "list") {
    const mirror = mirrorOf({ GATE_IMAGE_MIRROR: process.argv[3] ?? "" });
    if (!mirror) {
      console.error("usage: image-pull.mjs list <mirror, for example ghcr.io/pflanzendex>");
      process.exitCode = 2;
    } else {
      for (const image of Object.values(pinnedImages()))
        console.log(`${image} ${mirrorTarget(image, mirror)}`);
    }
  }
}
