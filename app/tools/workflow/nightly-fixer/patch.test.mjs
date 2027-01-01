// US-QG-02 (issue 2670): the patch the fixer agent hands over is read and checked before anything is applied.
import test from "node:test";
import assert from "node:assert/strict";
import { MAX_PATCH_BYTES, MAX_PATCH_FILES, parsePatch } from "./patch.mjs";

const MODIFY = `diff --git a/app/x.ts b/app/x.ts
index 1111111..2222222 100644
--- a/app/x.ts
+++ b/app/x.ts
@@ -1 +1 @@
-a
+b
`;

const ADD = `diff --git a/app/new.ts b/app/new.ts
new file mode 100644
index 0000000..3333333
--- /dev/null
+++ b/app/new.ts
@@ -0,0 +1 @@
+c
`;

const DELETE = `diff --git a/app/old.ts b/app/old.ts
deleted file mode 100644
index 4444444..0000000
--- a/app/old.ts
+++ /dev/null
@@ -1 +0,0 @@
-d
`;

test("US-QG-02: text before the first diff, a second ---/+++ pair and a mode other than 100644 or 100755 refuse the patch", () => {
  assert.equal(parsePatch(MODIFY).ok, true);
  assert.equal(parsePatch(`junk\n${MODIFY}`).ok, false, "text before the first diff");
  const second = MODIFY.replace("@@ -1 +1 @@", "--- a/other\n+++ b/other\n@@ -1 +1 @@");
  assert.equal(parsePatch(second).ok, false, "a second ---/+++ pair in the header");
  assert.equal(parsePatch(ADD.replace("100644", "100755")).ok, true, "an executable file");
  for (const mode of ["120000 ", "0120000", "120000\r", "100644 "]) {
    const text = ADD.replace("new file mode 100644", `new file mode ${mode}`);
    assert.equal(parsePatch(text).ok, false, `mode "${mode}"`);
  }
  const symlink = ADD.replace("new file mode 100644", "new file mode 120000");
  assert.equal(parsePatch(symlink).files[0].kind, "symlink");
});

const SYMLINK = `diff --git a/app/link b/app/link
new file mode 120000
index 0000000..5555555
--- /dev/null
+++ b/app/link
@@ -0,0 +1 @@
+../../etc/passwd
`;

const SUBMODULE = `diff --git a/vendor/x b/vendor/x
index 1111111..2222222 160000
--- a/vendor/x
+++ b/vendor/x
@@ -1 +1 @@
-Subproject commit 1111111
+Subproject commit 2222222
`;

const RENAME = `diff --git a/app/a.ts b/app/b.ts
similarity index 90%
rename from app/a.ts
rename to app/b.ts
index 1111111..2222222 100644
--- a/app/a.ts
+++ b/app/b.ts
@@ -1 +1 @@
-a
+b
`;

const BINARY = `diff --git a/app/p.png b/app/p.png
index 1111111..2222222 100644
Binary files a/app/p.png and b/app/p.png differ
`;

const QUOTED = `diff --git "a/app/q.ts" "b/app/q.ts"
--- "a/app/q.ts"
+++ "b/app/q.ts"
@@ -1 +1 @@
-a
+b
`;

test("US-QG-02: a modify, an add and a delete patch list their paths and kinds", () => {
  assert.deepEqual(parsePatch(MODIFY), {
    ok: true,
    files: [{ path: "app/x.ts", kind: "modify" }],
    problems: [],
  });
  assert.deepEqual(parsePatch(ADD).files, [{ path: "app/new.ts", kind: "add" }]);
  assert.deepEqual(parsePatch(DELETE).files, [{ path: "app/old.ts", kind: "delete" }]);
});

test("US-QG-02: a symlink, a submodule, a rename and a binary file are refused", () => {
  const cases = [
    [SYMLINK, "symlink"],
    [SUBMODULE, "submodule"],
    [RENAME, "rename"],
    [BINARY, "binary"],
  ];
  for (const [text, kind] of cases) {
    const result = parsePatch(text);
    assert.equal(result.ok, false, kind);
    assert.ok(
      result.problems.some((problem) => problem.endsWith(kind)),
      kind,
    );
  }
});

test("US-QG-02: a quoted path name is refused, so no escape sequence reaches the gate check", () => {
  const result = parsePatch(QUOTED);
  assert.equal(result.ok, false);
  assert.ok(result.problems.some((problem) => problem.endsWith("quoted")));
});

test("US-QG-02: an empty patch, an oversized one and one with too many files are refused", () => {
  assert.equal(parsePatch("").ok, false);
  assert.equal(parsePatch("hello").ok, false);
  assert.equal(parsePatch(MODIFY + "+".repeat(MAX_PATCH_BYTES)).ok, false);
  const many = Array.from({ length: MAX_PATCH_FILES + 1 }, (_, index) =>
    MODIFY.replaceAll("app/x.ts", `app/f${index}.ts`),
  ).join("");
  assert.equal(parsePatch(many).ok, false);
});
