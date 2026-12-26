// Tests for deploy/scripts/image-tags.sh and its inputs file image-inputs.txt (TE-22, #2965): the content tag of each GHCR image.
// Covered: the tag form and the seven variables, the real tree, the isolation of the tags (a change under packages/web moves the
// web tag only, a change under packages/api the api tag only, the edge Dockerfile moves its three images, the web build
// arguments move the web tag), the commit SHA and the build labels that never move a tag, a missing input that fails, the
// build arguments of web, and the COPY coverage: every COPY source of an image Dockerfile is an input of that image.
// The tree of a test is a fixture (IMAGE_TAGS_ROOT) with one file per input; the real inputs file is read as it is.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test, after } from "node:test";

// Folders this file makes are removed after it, also when a test fails (#1278).
const madeDirs = [];
after(() => {
  for (const dir of madeDirs) rmSync(dir, { recursive: true, force: true });
});
function tempDir(prefix) {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  madeDirs.push(dir);
  return dir;
}

const deployDir = new URL("../../../../config/deploy/", import.meta.url).pathname;
const appDir = new URL("../../../../", import.meta.url).pathname;
const script = join(deployDir, "scripts/image-tags.sh");
const inputsFile = join(deployDir, "scripts/image-inputs.txt");
const imageNames = ["api", "web", "proxy", "proxy-mail", "keycloak", "db-init", "tailscale"];
const variables = [
  "IMAGE_TAG_API",
  "IMAGE_TAG_WEB",
  "IMAGE_TAG_PROXY",
  "IMAGE_TAG_PROXY_MAIL",
  "IMAGE_TAG_KEYCLOAK",
  "IMAGE_TAG_DB_INIT",
  "IMAGE_TAG_TAILSCALE",
];
const baseEnv = { AUTH_URL: "https://auth.example.test", APP_URL: "https://app.example.test" };

// Runs the script with a clean environment (only PATH and the given variables); returns status and output.
function run(args, env = {}) {
  const result = spawnSync("bash", [script, ...args], {
    env: { PATH: process.env.PATH, ...baseEnv, ...env },
    encoding: "utf8",
  });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

// The tags of a tree as { IMAGE_TAG_API: "h-…", … }; fails the test when the script does not print them.
function tagsOf(env) {
  const result = run(["tags"], env);
  assert.equal(result.status, 0, result.stderr);
  const tags = {};
  for (const line of result.stdout.trim().split("\n")) {
    const [key, value] = line.split("=");
    tags[key] = value;
  }
  return tags;
}

// The inputs of the real inputs file: { image, kind, value } per line, comments and blank lines left out.
function readInputs(file) {
  return readFileSync(file, "utf8")
    .split("\n")
    .filter((line) => line.trim() !== "" && !line.startsWith("#"))
    .map((line) => {
      const [image, kind, ...rest] = line.split(" ");
      return { image, kind, value: rest.join(" ") };
    });
}

// A fixture tree with one file for every file and folder input of the real inputs file.
function fixtureTree() {
  const root = tempDir("image-tags-tree-");
  for (const input of readInputs(inputsFile)) {
    if (input.kind === "file" || input.kind === "dockerfile") {
      mkdirSync(dirname(join(root, input.value)), { recursive: true });
      writeFileSync(join(root, input.value), `${input.value}\n`);
    }
    if (input.kind === "dir") {
      mkdirSync(join(root, input.value), { recursive: true });
      writeFileSync(join(root, input.value, "fixture.txt"), `${input.value}\n`);
    }
  }
  return root;
}

// The variables whose tag moved: the tags before the change (default environment) against the tags after it, which runs
// `change` (a file written) and then uses the environment `envAfter` (a changed address, for instance).
function changedTags(root, change, envAfter = {}) {
  const before = tagsOf({ IMAGE_TAGS_ROOT: root, IMAGE_INPUTS: inputsFile });
  change();
  const after = tagsOf({ IMAGE_TAGS_ROOT: root, IMAGE_INPUTS: inputsFile, ...envAfter });
  return variables.filter((variable) => before[variable] !== after[variable]);
}

function writeIn(root, path, text) {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
}

// Parses the stages of a Dockerfile: FROM starts a stage, COPY lines are its sources (--from names another stage).
function stagesOf(text) {
  const stages = [];
  let current = null;
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (/^FROM\s/i.test(line)) {
      // FROM <base> [AS <name>], read word by word (the lint rule flags the nested quantifiers of a regex here).
      const words = line.split(/\s+/);
      const asAt = words.findIndex((word, i) => i >= 2 && word.toUpperCase() === "AS");
      current = {
        base: words[1],
        name: (asAt >= 0 ? words[asAt + 1] : undefined) ?? String(stages.length),
        copies: [],
        copiesFrom: [],
      };
      stages.push(current);
    } else if (current && /^COPY\s/i.test(line)) {
      const from = line.match(/--from=(\S+)/);
      if (from) {
        current.copiesFrom.push(from[1]);
        continue;
      }
      const tokens = line
        .split(/\s+/)
        .slice(1)
        .filter((token) => !token.startsWith("--"));
      current.copies.push(
        ...tokens.slice(0, -1).map((source) => source.replace(/\/$/, "").replace(/^\.\//, "")),
      );
    }
  }
  return stages;
}

// The stages that the target stage builds on: its base stage and the stages it copies from, followed through.
function reachableStages(stages, start) {
  const seen = new Set();
  const todo = [start];
  while (todo.length > 0) {
    const index = todo.pop();
    if (seen.has(index)) continue;
    seen.add(index);
    const stage = stages[index];
    const base = stages.findIndex((other, i) => i < index && other.name === stage.base);
    if (base >= 0) todo.push(base);
    for (const name of stage.copiesFrom) {
      const from = stages.findIndex((other) => other.name === name);
      if (from >= 0) todo.push(from);
    }
  }
  return [...seen];
}

// The COPY sources of the stages of one image that no input of that image covers: [{ stage, source }].
function uncoveredSources(dockerfileText, target, inputs) {
  const stages = stagesOf(dockerfileText);
  const start = target ? stages.findIndex((stage) => stage.name === target) : stages.length - 1;
  assert.ok(start >= 0, `no stage named ${target}`);
  const covered = (source) =>
    inputs.some((input) => {
      if (input.kind === "file" || input.kind === "dockerfile") return input.value === source;
      if (input.kind === "dir")
        return source === input.value || source.startsWith(`${input.value}/`);
      return false;
    });
  const missing = [];
  for (const index of reachableStages(stages, start)) {
    for (const source of stages[index].copies) {
      if (!covered(source)) missing.push({ stage: stages[index].name, source });
    }
  }
  return missing;
}

function targetOf(inputs) {
  const literal = inputs.find(
    (input) => input.kind === "literal" && input.value.startsWith("target="),
  );
  return literal ? literal.value.slice("target=".length) : "";
}

test("TE-22 the script prints one IMAGE_TAG_<NAME>=h-<20 hex digits> line per image, in the order of names", () => {
  const tags = tagsOf({ IMAGE_TAGS_ROOT: fixtureTree(), IMAGE_INPUTS: inputsFile });
  assert.deepEqual(Object.keys(tags), variables);
  for (const value of Object.values(tags)) assert.match(value, /^h-[0-9a-f]{20}$/);
  const names = run(["names"]);
  assert.equal(names.status, 0);
  assert.deepEqual(names.stdout.trim().split("\n"), imageNames);
});

test("TE-22 the real tree gives a tag to each image (the inputs of the real files exist)", () => {
  const result = run(["tags"], { IMAGE_TAGS_ROOT: appDir, IMAGE_INPUTS: inputsFile });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout.trim().split("\n").length, 7);
});

test("TE-22 a change under packages/web moves the web tag and no tag of an image that does not copy it", () => {
  const root = fixtureTree();
  const moved = changedTags(
    root,
    () => writeIn(root, "packages/web/src/new-screen.tsx", "export {};\n"),
    { IMAGE_TAGS_ROOT: root },
  );
  assert.deepEqual(moved, ["IMAGE_TAG_WEB"]);
});

test("TE-22 a change under packages/api moves the api tag only", () => {
  const root = fixtureTree();
  const moved = changedTags(root, () => writeIn(root, "packages/api/src/route.ts", "export {};\n"));
  assert.deepEqual(moved, ["IMAGE_TAG_API"]);
});

test("TE-22 a change to the edge Dockerfile moves its three images (web, proxy, proxy-mail) and no other", () => {
  const root = fixtureTree();
  const moved = changedTags(root, () =>
    writeIn(root, "config/deploy/docker/edge/Dockerfile", "FROM scratch\n"),
  );
  assert.deepEqual(moved.sort(), ["IMAGE_TAG_PROXY", "IMAGE_TAG_PROXY_MAIL", "IMAGE_TAG_WEB"]);
});

test("TE-22 a change to the Caddyfile of the proxy moves proxy and proxy-mail, not web", () => {
  const root = fixtureTree();
  const moved = changedTags(root, () =>
    writeIn(root, "config/deploy/docker/edge/proxy.Caddyfile", "example.test {\n}\n"),
  );
  assert.deepEqual(moved.sort(), ["IMAGE_TAG_PROXY", "IMAGE_TAG_PROXY_MAIL"]);
});

test("TE-22 a change to the keycloak theme moves the keycloak tag only", () => {
  const root = fixtureTree();
  const moved = changedTags(root, () =>
    writeIn(root, "config/dev/keycloak-theme/pflanzendex/login/new.ftl", "<html/>\n"),
  );
  assert.deepEqual(moved, ["IMAGE_TAG_KEYCLOAK"]);
});

test("TE-22 the web build arguments move the web tag only: a new sign-in or API address", () => {
  const root = fixtureTree();
  const authMoved = changedTags(root, () => {}, { AUTH_URL: "https://other-auth.example.test" });
  assert.deepEqual(authMoved, ["IMAGE_TAG_WEB"]);
  const appMoved = changedTags(root, () => {}, { APP_URL: "https://other-app.example.test" });
  assert.deepEqual(appMoved, ["IMAGE_TAG_WEB"]);
});

test("TE-22 the commit SHA and the labels of the build (GIT_SHA, APP_VERSION, GITHUB_SHA) never change a tag", () => {
  const root = fixtureTree();
  const plain = tagsOf({ IMAGE_TAGS_ROOT: root, IMAGE_INPUTS: inputsFile });
  const labelled = tagsOf({
    IMAGE_TAGS_ROOT: root,
    IMAGE_INPUTS: inputsFile,
    GITHUB_SHA: "f".repeat(40),
    GIT_SHA: "e".repeat(40),
    APP_VERSION: "9.9.9",
  });
  assert.deepEqual(labelled, plain);
});

test("TE-22 a missing input fails with its path and prints no tag", () => {
  const root = fixtureTree();
  rmSync(join(root, "config/deploy/docker/tailscale/serve.json"));
  const result = run(["tags"], { IMAGE_TAGS_ROOT: root, IMAGE_INPUTS: inputsFile });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /config\/deploy\/docker\/tailscale\/serve\.json/);
  assert.equal(result.stdout, "");
});

test("TE-22 the web build arguments are the sign-in and API addresses of the environment; other images have none", () => {
  const web = run(["build-args", "web"], {
    AUTH_URL: "https://auth.example.test",
    APP_URL: "https://app.example.test",
  });
  assert.equal(web.status, 0, web.stderr);
  assert.deepEqual(web.stdout.trim().split("\n"), [
    "VITE_OIDC_AUTHORITY=https://auth.example.test/realms/pflanzendex",
    "VITE_OIDC_CLIENT_ID=pflanzendex-web",
    "VITE_API_URL=https://app.example.test/api",
  ]);
  const api = run(["build-args", "api"]);
  assert.equal(api.status, 0);
  assert.equal(api.stdout, "");
});

test("TE-22 web without AUTH_URL fails instead of building a bundle without sign-in", () => {
  const result = run(["build-args", "web"], { AUTH_URL: "" });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /AUTH_URL is missing/);
});

test("TE-22 an unknown image or an unknown command is a usage error", () => {
  assert.equal(run(["build-args", "nope"]).status, 1);
  assert.equal(run([]).status, 2);
  assert.equal(run(["tags", "extra"]).status, 2);
});

test("TE-22 every COPY source of an image Dockerfile is an input of that image", () => {
  const inputs = readInputs(inputsFile);
  for (const name of imageNames) {
    const own = inputs.filter((input) => input.image === name);
    const dockerfile = own.find((input) => input.kind === "dockerfile");
    assert.ok(dockerfile, `${name} has no dockerfile input`);
    const text = readFileSync(join(appDir, dockerfile.value), "utf8");
    const missing = uncoveredSources(text, targetOf(own), own);
    assert.deepEqual(
      missing,
      [],
      `${name}: COPY sources that are no input of ${name} in image-inputs.txt`,
    );
  }
});

test("TE-22 a COPY source that the inputs of the image do not list fails the coverage check", () => {
  const dockerfile = [
    "FROM node AS build",
    "COPY --link package.json ./",
    "COPY --link secret.txt /secret.txt",
    "FROM build AS app",
    "COPY --link --from=build /x /y",
  ].join("\n");
  const inputs = [{ image: "x", kind: "file", value: "package.json" }];
  assert.deepEqual(uncoveredSources(dockerfile, "", inputs), [
    { stage: "build", source: "secret.txt" },
  ]);
});

test("TE-22 a COPY of a stage that the target does not build on is not an input of the target", () => {
  const dockerfile = [
    "FROM caddy AS caddy",
    "FROM caddy AS proxy",
    "COPY --link proxy.Caddyfile /etc/Caddyfile",
    "FROM node AS build",
    "COPY --link other.json ./",
  ].join("\n");
  const inputs = [{ image: "proxy", kind: "file", value: "proxy.Caddyfile" }];
  assert.deepEqual(uncoveredSources(dockerfile, "proxy", inputs), []);
});

test("TE-22 the inputs file names each image with its Dockerfile and only known kinds", () => {
  const inputs = readInputs(inputsFile);
  for (const name of imageNames) {
    const own = inputs.filter((input) => input.image === name);
    assert.equal(
      own.filter((input) => input.kind === "dockerfile").length,
      1,
      `${name} needs one dockerfile input`,
    );
  }
  assert.deepEqual([...new Set(inputs.map((input) => input.kind))].sort(), [
    "buildarg",
    "dir",
    "dockerfile",
    "file",
    "literal",
  ]);
  for (const input of inputs)
    assert.ok(imageNames.includes(input.image), `unknown image ${input.image}`);
});
