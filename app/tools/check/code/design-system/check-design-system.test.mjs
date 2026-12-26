import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it, after } from "node:test";
import { compare, NON_BASELINEABLE_RULES, scan, toEntries } from "./check-design-system.mjs";

// Folders this file makes are removed after it, also when a test fails (#1278).
const madeDirs = [];
after(() => {
  for (const dir of madeDirs) fs.rmSync(dir, { recursive: true, force: true });
});
function tempDir(prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  madeDirs.push(dir);
  return dir;
}

function web(files) {
  const dir = tempDir("ds-");
  for (const [rel, content] of Object.entries(files)) {
    const p = path.join(dir, rel);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, content);
  }
  return dir;
}
const stack = JSON.stringify({
  dependencies: Object.fromEntries(
    [
      "tailwindcss",
      "class-variance-authority",
      "clsx",
      "tailwind-merge",
      "react-hook-form",
      "zod",
    ].map((n) => [n, "1"]),
  ),
});

describe("design system gate (docs/guides/reference/design-system.md section 6)", () => {
  it("passes a compliant package", () => {
    const dir = web({
      "package.json": stack,
      "src/shared/lib/utils.ts": "export {};\n",
      "src/shared/ui/button.tsx": 'export const B = () => <button className="h-dvh" />;\n',
      "src/care/a.tsx": 'import { x } from "@/light";\n',
    });
    assert.equal(scan(dir).size, 0);
  });

  it("flags desktop-first queries, vh, colors, inline style, outline and raw controls", () => {
    const dir = web({
      "package.json": stack,
      "src/shared/lib/utils.ts": "",
      "src/shared/ui/x.ts": "",
      "src/a.css":
        "@media (max-width: 600px) { a { color: #fff; outline: none; height: 100vh } }\n",
      "src/b.tsx":
        'export const B = () => <input style={{ width: 3 }} className="bg-green-600 max-md:flex" />;\n',
    });
    const keys = [...scan(dir).keys()].sort();
    assert.deepEqual(keys, [
      "DS-12|a.css",
      "DS-12|b.tsx",
      "DS-21|a.css",
      "DS-27|a.css",
      "DS-27|b.tsx",
      "DS-32|b.tsx",
      "DS-33|a.css",
      "DS-37|a.css",
      "DS-48|b.tsx",
    ]);
  });

  it("allows CSS-variable inline style and tokens in the token file", () => {
    const dir = web({
      "package.json": stack,
      "src/shared/lib/utils.ts": "",
      "src/shared/ui/x.ts": "",
      "src/styles/tokens.css": ":root { --a: #fff; }\n",
      "src/b.tsx": 'export const B = () => <i style={{ "--value": 3 }} />;\n',
    });
    assert.equal(scan(dir).size, 0);
  });

  it("US-QS-15 · DS-37 allows outline none only under the owner's exact selector in tokens.css", () => {
    const base = { "package.json": stack, "src/shared/lib/utils.ts": "", "src/shared/ui/x.ts": "" };
    const exact =
      '@layer base {\n  :root:not([data-input="keyboard"]) :is(h1, main)[tabindex="-1"]:focus {\n    outline: none;\n  }\n}\n';
    assert.equal(scan(web({ ...base, "src/styles/tokens.css": exact })).size, 0);
    const widened = exact.replace(":is(h1, main)", ":is(h1, main, button)");
    assert.deepEqual(
      [...scan(web({ ...base, "src/styles/tokens.css": widened })).keys()],
      ["DS-37|styles/tokens.css"],
    );
    const elsewhere = "h1 { outline: none; }\n";
    assert.deepEqual(
      [...scan(web({ ...base, "src/styles/tokens.css": elsewhere })).keys()],
      ["DS-37|styles/tokens.css"],
    );
    const outside = web({ ...base, "src/a.css": exact });
    assert.ok(scan(outside).has("DS-37|a.css"));
  });

  it("US-QS-15 · DS-37 reads blocks by braces: comments and the forced-colors ring are not violations", () => {
    const base = { "package.json": stack, "src/shared/lib/utils.ts": "", "src/shared/ui/x.ts": "" };
    const css =
      "/* outline: none is explained here */\n@media (forced-colors: active) {\n  :focus-visible {\n    outline: 2px solid Highlight;\n    outline-offset: 2px;\n  }\n}\n";
    assert.equal(scan(web({ ...base, "src/styles/tokens.css": css })).size, 0);
  });

  it("QG-U4 · no css outside styles: a new module stylesheet fails, tokens.css passes", () => {
    const base = { "package.json": stack, "src/shared/lib/utils.ts": "", "src/shared/ui/x.ts": "" };
    const bad = web({ ...base, "src/wishlist/wishlist.css": ".a { margin: 0; }\n" });
    assert.deepEqual([...scan(bad).keys()], ["DS-33|wishlist/wishlist.css"]);
    const empty = web({ ...base, "src/wishlist/empty.css": "" });
    assert.deepEqual([...scan(empty).keys()], ["DS-33|wishlist/empty.css"]);
    const legacy = web({ ...base, "src/style.css": ":root { --a: #fff; }\n" });
    assert.ok(scan(legacy).has("DS-33|style.css"));
    assert.ok(scan(legacy).has("DS-27|style.css"));
    const ok = web({ ...base, "src/styles/tokens.css": "@layer base { a { @apply p-2; } }\n" });
    assert.equal(scan(ok).size, 0);
  });

  it("QG-U4 · no css outside styles: @apply and style tags in components fail", () => {
    const dir = web({
      "package.json": stack,
      "src/shared/lib/utils.ts": "",
      "src/shared/ui/x.ts": "",
      "src/a.tsx": 'export const A = () => <style>{".a { @apply p-2; }"}</style>;\n',
    });
    assert.deepEqual([...scan(dir).keys()], ["DS-33|a.tsx"]);
  });

  it("checks layer imports", () => {
    const dir = web({
      "package.json": stack,
      "src/shared/lib/utils.ts": "",
      "src/shared/ui/x.tsx": 'import { a } from "@/care";\n',
      "src/shared/patterns/y.tsx": 'import { a } from "@/care";\n',
      "src/care/z.tsx": 'import { a } from "@/light/deep/file";\n',
    });
    const keys = [...scan(dir).keys()].sort();
    assert.deepEqual(keys, [
      "DS-01|shared/ui/x.tsx",
      "DS-02|shared/patterns/y.tsx",
      "DS-42|care/z.tsx",
    ]);
  });

  // The import rules only: the keys of DS-01, DS-02 and DS-42 for these files.
  const importKeys = (files) =>
    [...scan(web({ "package.json": stack, ...files })).keys()]
      .filter((key) => /^DS-(?:01|02|42)\|/.test(key))
      .sort();

  it("QG-U4 issue 3128: a relative path into another module is a deep import like @/", () => {
    const keys = importKeys({
      "src/care/deep.tsx": 'import { a } from "../light/zones/zone";\n',
      "src/care/log/data.tsx": 'import { a } from "../../shared/data/api";\n',
      "src/care/log/lazy.tsx": 'const a = () => import("../../light/zones/zone");\n',
      "src/care/log/index-of.tsx":
        'import { a } from "../../light";\nimport { b } from "../../shared/data/index";\n',
      "src/care/log/own.tsx": 'import { a } from "../plan/plan";\nimport { b } from "./row";\n',
      "src/care/log/own-alias.tsx": 'import { a } from "@/care/plan/plan";\n',
    });
    assert.deepEqual(keys, [
      "DS-42|care/deep.tsx",
      "DS-42|care/log/data.tsx",
      "DS-42|care/log/lazy.tsx",
      "DS-42|care/log/own-alias.tsx",
    ]);
  });

  it("QG-U4 issue 3128: ui and patterns stay below the modules on relative paths too", () => {
    const keys = importKeys({
      "src/shared/ui/x.tsx": 'import { a } from "../../care";\n',
      "src/shared/ui/up.tsx": 'import { a } from "../patterns/y";\n',
      "src/shared/ui/ok.tsx": 'import { a } from "../lib/utils";\n',
      "src/shared/patterns/y.tsx": 'import { a } from "../../care";\n',
    });
    assert.deepEqual(keys, [
      "DS-01|shared/ui/up.tsx",
      "DS-01|shared/ui/x.tsx",
      "DS-02|shared/patterns/y.tsx",
    ]);
  });

  it("QG-U4 issue 3128: a .ts file is checked for its imports, and for nothing else", () => {
    const files = {
      "src/care/use-send.ts": 'import { a } from "@/light/zones/zone";\n',
      "src/care/use-key.ts": '"use client";\nexport const a = () => localStorage.getItem("k");\n',
      "src/care/use-send.test.ts": 'import { a } from "@/light/zones/zone";\n',
      "src/shared/ui/x.ts": 'import { a } from "@/care";\n',
      "src/shared/lib/utils.ts": "",
    };
    const keys = [...scan(web({ "package.json": stack, ...files })).keys()].sort();
    assert.deepEqual(keys, ["DS-01|shared/ui/x.ts", "DS-42|care/use-send.ts"]);
  });

  it("QG-U4 issue 3128: the layer of shared/data names its files, and news holds texts only", () => {
    const keys = importKeys({
      "src/shared/request/use-request.ts": 'import { a } from "@/shared/data/api";\n',
      "src/shared/platform/outbox.ts": 'import { a } from "@/shared/data/api";\n',
      "src/shared/testing/setup.tsx": 'import { a } from "../data/api";\n',
      "src/shared/lib/format.ts": 'import { a } from "@/shared/data/api";\n',
      "src/shared/platform/zone.ts": 'import { a } from "@/light/zones/zone";\n',
      "src/account/news.ts": 'import a from "@/news/news.de.json";\n',
    });
    assert.deepEqual(keys, ["DS-42|shared/lib/format.ts", "DS-42|shared/platform/zone.ts"]);
  });

  it("flags SPA-irrelevant directives and device APIs outside shared/platform/ (DS-07, DS-10)", () => {
    const dir = web({
      "package.json": stack,
      "src/shared/lib/utils.ts": "",
      "src/shared/ui/x.ts": "",
      "src/a.tsx": '"use client";\nexport const a = () => localStorage.getItem("k");\n',
      "src/shared/platform/storage.tsx": 'export const s = () => localStorage.getItem("k");\n',
    });
    assert.deepEqual([...scan(dir).keys()].sort(), ["DS-07|a.tsx", "DS-10|a.tsx"]);
  });

  it("reports the missing design system stack (DS-73)", () => {
    const keys = [...scan(web({ "package.json": "{}" })).keys()];
    assert.ok(keys.includes("DS-73|dependency:tailwindcss"));
    assert.ok(keys.includes("DS-73|missing:src/shared/ui"));
  });

  it("ratchets: new and grown violations fail, fixed ones must leave the baseline", () => {
    const counts = new Map([
      ["DS-12|a.css", 2],
      ["DS-21|b.css", 1],
    ]);
    const entries = [
      { rule: "DS-12", file: "a.css", count: 1 },
      { rule: "DS-32", file: "c.css", count: 1 },
    ];
    const problems = compare(counts, entries);
    assert.equal(problems.length, 3);
    assert.match(problems[0], /DSB-1 DS-12 a.css/);
    assert.match(problems[1], /DSB-1 DS-21 b.css/);
    assert.match(problems[2], /DSB-2 DS-32 c.css/);
    assert.deepEqual(compare(counts, toEntries(counts)), []);
  });

  const good = `import { cva } from "class-variance-authority";
import { cn } from "@/shared/lib/utils";
const v = cva("base", {
  variants: { variant: { a: "x", b: "y" } },
  defaultVariants: { variant: "a" },
});
export function C({ className, variant }: { className?: string; variant?: "a" | "b" }) {
  return <i className={cn(v({ variant }), className)} />;
}
`;
  const ui = (content, name = "c") => ({
    "package.json": stack,
    "src/shared/lib/utils.ts": "",
    [`src/shared/ui/${name}.tsx`]: content,
  });
  const run = (files) => {
    const locations = new Map();
    const counts = scan(web(files), locations);
    return { keys: [...counts.keys()].sort(), locations, counts };
  };

  it("QG-U4 · DS-34 passes a cva + cn component with defaultVariants", () => {
    const { keys } = run(ui(good));
    assert.deepEqual(keys, []);
  });

  it("QG-U4 · DS-34 fails a ternary in className and names the rule and the line", () => {
    const src =
      'export const C = ({ isOn }: { isOn: boolean }) => (\n  <i className={isOn ? "a" : "b"} />\n);\n';
    const { keys, locations, counts } = run(ui(src));
    assert.deepEqual(keys, ["DS-34|shared/ui/c.tsx"]);
    assert.deepEqual(locations.get("DS-34|shared/ui/c.tsx"), [2]);
    const [problem] = compare(counts, [], locations);
    assert.match(problem, /DSB-1 DS-34 shared\/ui\/c\.tsx.*line 2/);
  });

  it("QG-U4 · DS-34 fails && inside cn() in className, but allows it with cva", () => {
    const bad =
      'export const C = ({ on }: { on: boolean }) => (\n  <i className={cn("a",\n on && "b")} />\n);\n';
    assert.deepEqual(run(ui(bad)).keys, ["DS-34|shared/ui/c.tsx"]);
    assert.deepEqual(
      run(ui(`${good}const x = (on: boolean) => <i className={cn(on && "b")} />;\n`)).keys,
      [],
    );
  });

  it("QG-U4 · DS-34 ignores ?. and ?? and ternaries outside className", () => {
    const src =
      'export const C = (p: { a?: { b: string } }) => <i className={cn("a", p.a?.b ?? "c")} />;\nconst n = p ? 1 : 2;\n';
    assert.deepEqual(run(ui(src)).keys, []);
  });

  it("QG-U4 · DS-34 fails variant/size props without cva", () => {
    const src = 'type P = {\n  variant?: "a" | "b";\n};\nexport const C = (_: P) => <i />;\n';
    const { keys, locations } = run(ui(src));
    assert.deepEqual(keys, ["DS-34|shared/ui/c.tsx"]);
    assert.deepEqual(locations.get(keys[0]), [2]);
  });

  it("QG-U4 · DS-34 does not apply outside shared/ui or to stories", () => {
    const src = 'export const C = ({ o }: { o: boolean }) => <i className={o ? "a" : "b"} />;\n';
    const files = {
      ...ui("", "ok"),
      "src/shared/patterns/s.tsx": src,
      "src/shared/ui/c.stories.tsx": src,
    };
    assert.deepEqual(run(files).keys, []);
  });

  it("QG-U4 · DS-31 fails template literals and concatenation in className under shared/ui and shared/patterns", () => {
    const files = {
      ...ui("", "ok"),
      "src/shared/ui/t.tsx":
        "export const T = ({ a }: { a: string }) => <i className={`x ${a}`} />;\n",
      "src/shared/patterns/c.tsx":
        'export const C = ({ a }: { a: string }) => <i className={"x " + a} />;\n',
      "src/shared/patterns/ok.tsx": 'export const O = () => <i className={cn("x")} />;\n',
    };
    assert.deepEqual(run(files).keys, ["DS-31|shared/patterns/c.tsx", "DS-31|shared/ui/t.tsx"]);
  });

  it("FR-QG-20 · DS-31 fails a template literal in a module component and names the line", () => {
    const src = "export const X = ({ a }: { a: string }) => (\n  <i className={`x ${a}`} />\n);\n";
    const { keys, locations } = run({ ...ui("", "ok"), "src/care/x/x.tsx": src });
    assert.deepEqual(keys, ["DS-31|care/x/x.tsx"]);
    assert.deepEqual(locations.get("DS-31|care/x/x.tsx"), [2]);
  });

  it("FR-QG-20 · DS-31 fails concatenation in a module component and passes cn()", () => {
    const concat = 'export const X = ({ a }: { a: string }) => <i className={"x " + a} />;\n';
    assert.deepEqual(run({ ...ui("", "ok"), "src/wishlist/x/x.tsx": concat }).keys, [
      "DS-31|wishlist/x/x.tsx",
    ]);
    const merged = 'export const X = ({ a }: { a: string }) => <i className={cn("x", a)} />;\n';
    assert.deepEqual(run({ ...ui("", "ok"), "src/wishlist/x/x.tsx": merged }).keys, []);
  });

  it("FR-QG-20 · DS-35 fails a module cva() without defaultVariants and names the line", () => {
    const src =
      'import { cva } from "class-variance-authority";\n\nconst v = cva("base", {\n  variants: { a: { b: "c" } },\n});\nexport const C = () => <i className={v()} />;\n';
    const { keys, locations } = run({ ...ui("", "ok"), "src/collection/x/x.tsx": src });
    assert.deepEqual(keys, ["DS-35|collection/x/x.tsx"]);
    assert.deepEqual(locations.get(keys[0]), [3]);
  });

  it("FR-QG-20 · DS-35 passes a module cva() with defaultVariants", () => {
    const src =
      'import { cva } from "class-variance-authority";\n\nconst v = cva("base", {\n  variants: { a: { b: "c" } },\n  defaultVariants: { a: "b" },\n});\nexport const C = () => <i className={v()} />;\n';
    assert.deepEqual(run({ ...ui("", "ok"), "src/collection/x/x.tsx": src }).keys, []);
  });

  it("FR-QG-20 · DS-31 and DS-35 skip a module story file", () => {
    const src =
      'import { cva } from "class-variance-authority";\nconst v = cva("base", { variants: { a: { b: "c" } } });\nexport const S = () => <i className={`x ${v()}`} />;\n';
    assert.deepEqual(run({ ...ui("", "ok"), "src/care/x/x.stories.tsx": src }).keys, []);
  });

  it("QG-U4 · DS-35 fails a cva call without defaultVariants and names the line", () => {
    const src =
      'import { cva } from "class-variance-authority";\n\nconst v = cva("base", {\n  variants: { a: { b: "c" } },\n});\nexport const C = () => <i className={v()} />;\n';
    const { keys, locations } = run(ui(src));
    assert.deepEqual(keys, ["DS-35|shared/ui/c.tsx"]);
    assert.deepEqual(locations.get(keys[0]), [3]);
  });

  it("QG-U4 · DS-35 accepts cva with defaultVariants", () => {
    assert.deepEqual(run(ui(good)).keys, []);
  });

  it("QG-U4 · DS-36 fails a ui component that accepts className but never calls cn()", () => {
    const src =
      "export const C = ({ className }: { className?: string }) => <i className={className} />;\n";
    assert.deepEqual(run(ui(src)).keys, ["DS-36|shared/ui/c.tsx"]);
    assert.deepEqual(run(ui('export const C = () => <i className="x" />;\n')).keys, []);
  });

  it("QG-U4 · DS-48 cannot be baselined", () => {
    const files = {
      ...ui("", "ok"),
      "src/wishlist/foo.tsx": "export const F = () => <button />;\n",
    };
    const { counts, locations } = run(files);
    const entry = { rule: "DS-48", file: "wishlist/foo.tsx", count: 1 };
    const problems = compare(counts, [entry], locations);
    assert.ok(problems.some((p) => /^DSB-1 DS-48 wishlist\/foo\.tsx/.test(p)));
    assert.ok(problems.some((p) => /^DSB-3 DS-48 wishlist\/foo\.tsx/.test(p)));
    assert.ok(compare(counts, [], locations).some((p) => /^DSB-1 DS-48/.test(p)));
  });

  it("DS-48 issue 452 · flags raw controls found by the AST, positive cases", () => {
    const cases = {
      button: "<button />",
      input: "<input />",
      select: "<select />",
      textarea: "<textarea />",
      form: "<form onSubmit={f} />",
      role: '<div role="button" tabIndex={0} />',
      roleLink: "<span role={'switch'} />",
      anchorOnClick: "<a onClick={go}>x</a>",
      anchorHashHref: '<a href="#" onClick={go}>x</a>',
    };
    for (const [name, jsx] of Object.entries(cases)) {
      const { keys } = run({ ...ui("", "ok"), "src/w/a.tsx": `export const A = () => ${jsx};\n` });
      assert.deepEqual(keys, ["DS-48|w/a.tsx"], name);
    }
  });

  it("DS-48 issue 452 · reports the line of every violation", () => {
    const src =
      'export const A = () => (\n  <div>\n    <form />\n    <i role="tab" />\n  </div>\n);\n';
    const { locations, counts } = run({ ...ui("", "ok"), "src/w/a.tsx": src });
    assert.equal(counts.get("DS-48|w/a.tsx"), 2);
    assert.deepEqual(locations.get("DS-48|w/a.tsx"), [3, 4]);
  });

  it("DS-48 issue 452 · asChild children, ui files, links and non-interactive roles pass", () => {
    const pass = {
      asChild: "<Trigger asChild><button /></Trigger>",
      asChildAnchor: "<Slot asChild><a onClick={go}>x</a></Slot>",
      asChildForm: "<Slot asChild>\n<form />\n</Slot>",
      link: '<a href="/x">x</a>',
      plainAnchor: "<a>x</a>",
      roleStatus: '<div role="status" />',
      roleDynamic: "<div role={r} />",
      text: '<p>{"<button>"}</p>',
    };
    for (const [name, jsx] of Object.entries(pass)) {
      const { keys } = run({ ...ui("", "ok"), "src/w/a.tsx": `export const A = () => ${jsx};\n` });
      assert.deepEqual(keys, [], name);
    }
    const inUi = 'export const A = () => <div role="button"><form /><a onClick={go} /></div>;\n';
    assert.deepEqual(run(ui(inUi)).keys, []);
  });

  it("DS-48 issue 564 · an interactive role on a component imported from shared/ui is allowed", () => {
    const imp = (line, jsx) => `${line}\nexport const A = () => ${jsx};\n`;
    const ok = {
      alias: imp('import { Button } from "@/shared/ui/button";', '<Button role="tab" />'),
      aliasMenu: imp('import { Button } from "@/shared/ui/button";', '<Button role="menuitem" />'),
      renamed: imp('import { Button as B } from "@/shared/ui/button";', '<B role="option" />'),
      relative: imp('import { Button } from "../../shared/ui/button";', '<Button role="tab" />'),
      defaultImport: imp('import Chip from "@/shared/ui/chip";', '<Chip role="tab" />'),
    };
    for (const [name, src] of Object.entries(ok)) {
      assert.deepEqual(run({ ...ui("", "ok"), "src/w/a.tsx": src }).keys, [], name);
    }
  });

  it("DS-48 issue 564 · raw controls and roles on other elements stay flagged", () => {
    const imp = (line, jsx) => `${line}\nexport const A = () => ${jsx};\n`;
    const btn = 'import { Button } from "@/shared/ui/button";';
    const bad = {
      div: imp(btn, '<div role="tab" />'),
      span: imp(btn, '<span role="menuitem" />'),
      li: imp(btn, '<li role="option" />'),
      anchor: imp(btn, '<a role="tab" onClick={go} />'),
      rawButton: imp(btn, '<button role="tab" />'),
      rawInput: imp(btn, '<input role="combobox" />'),
      otherImport: imp('import { Button } from "./button";', '<Button role="tab" />'),
      sharedImport: imp(
        'import { Button } from "@/shared/patterns/button";',
        '<Button role="tab" />',
      ),
      libImport: imp('import { Button } from "some-lib";', '<Button role="tab" />'),
      notImported: '<Button role="tab" />',
      typeOnly: imp('import type { Button } from "@/shared/ui/button";', '<Button role="tab" />'),
      shadowedName: imp('import { Button } from "@/shared/ui/button";', '<Other role="tab" />'),
      prefixPath: imp('import { Button } from "@/shared/uikit/button";', '<Button role="tab" />'),
    };
    for (const [name, src] of Object.entries(bad)) {
      const source = src.includes("import") ? src : `export const A = () => ${src};\n`;
      assert.deepEqual(
        run({ ...ui("", "ok"), "src/w/a.tsx": source }).keys,
        ["DS-48|w/a.tsx"],
        name,
      );
    }
  });

  it("DS-48 issue 505 · a raw form is flagged, also directly under the Form provider", () => {
    for (const jsx of ["<Form {...f}><form /></Form>", "<Form {...f}><div><form /></div></Form>"]) {
      const { keys } = run({ ...ui("", "ok"), "src/w/a.tsx": `export const A = () => ${jsx};\n` });
      assert.deepEqual(keys, ["DS-48|w/a.tsx"], jsx);
    }
    const formRoot = "export const FormRoot = () => <Form {...f}><form noValidate /></Form>;\n";
    assert.deepEqual(run(ui(formRoot)).keys, []);
  });

  it("DS-48 issue 452 · asChild exempts only the direct child, not nested controls", () => {
    const jsx = "<Slot asChild><span><button /></span></Slot>";
    const { keys } = run({ ...ui("", "ok"), "src/w/a.tsx": `export const A = () => ${jsx};\n` });
    assert.deepEqual(keys, ["DS-48|w/a.tsx"]);
  });

  it("QG-U4 · closed rules reject every baseline entry, even a stale one", () => {
    assert.deepEqual([...NON_BASELINEABLE_RULES].sort(), [
      "DS-01",
      "DS-02",
      "DS-07",
      "DS-27",
      "DS-37",
      "DS-42",
      "DS-48",
    ]);
    for (const rule of NON_BASELINEABLE_RULES) {
      const problems = compare(new Map(), [{ rule, file: "x.tsx", count: 1 }]);
      assert.ok(
        problems.some((p) => p.startsWith(`DSB-3 ${rule} x.tsx`)),
        rule,
      );
    }
    assert.deepEqual(
      compare(new Map([["DS-12|a.css", 1]]), [{ rule: "DS-12", file: "a.css", count: 1 }]),
      [],
    );
  });

  it("QG-U4 · raw controls in shared/ui pass", () => {
    const src =
      "export const C = () => (\n  <div>\n    <button />\n    <input />\n    <select />\n    <textarea />\n  </div>\n);\n";
    assert.deepEqual(run(ui(src)).keys, []);
  });

  it("QG-U4 · the committed baseline has no entry for a closed rule", () => {
    const file = path.join(
      import.meta.dirname,
      "../../../../config/gates/baselines/quality-ds-baseline.json",
    );
    const { entries } = JSON.parse(fs.readFileSync(file, "utf8"));
    assert.deepEqual(
      entries.filter((e) => NON_BASELINEABLE_RULES.has(e.rule)),
      [],
    );
  });
});
