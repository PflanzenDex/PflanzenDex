import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { checkSheetRegister, shrunkBaseline } from "./check-sheet-register.mjs";
import { isProductSource } from "./reader/sheet-register-sources.mjs";

// The sheet register (FX-41, US-QS-32, issue 2748): the pure check over in-memory sources, one case per rule.
const SRC = "packages/web/src";
const FILE = `${SRC}/feature/feature.tsx`;
const task = (id, file = FILE, cls = "fill-in") => ({
  id,
  destination: "feature",
  file,
  class: cls,
  endsWith: "Speichern",
});
const read = (id, file = FILE, step = "account") => ({ kind: "layer", id, file, step });
const register = (layers = [], extra = {}) => ({
  layers,
  externalLinks: [],
  dynamic: [],
  ...extra,
});
const baseline = (entries = [], extra = {}) => ({ maxEntries: entries.length, entries, ...extra });
const run = (files, reg = register(), base = baseline()) =>
  checkSheetRegister({ texts: new Map(Object.entries(files)), register: reg, baseline: base });
const codes = (errors) => errors.map((e) => e.split(" ")[0]);
const oneError = (result, code) => {
  assert.equal(result.errors.length, 1, result.errors.join("\n"));
  assert.ok(result.errors[0].startsWith(`${code} `), result.errors[0]);
  return result.errors[0];
};

describe("US-QS-32 sheet register: layer ids (SR-1, SR-2)", () => {
  it("US-QS-32 a task sheet with a registered id in its own file passes", () => {
    const files = {
      [FILE]: `export function F() { return <LayerSheet id="new" title="Neu">{null}</LayerSheet>; }`,
    };
    assert.deepEqual(run(files, register([task("new")])).errors, []);
  });

  it("US-QS-32 SR-1 an id that no entry names is reported with its file and line", () => {
    const files = {
      [FILE]: `\nexport function F() { return <LayerSheet id="zz" title="Z">{null}</LayerSheet>; }`,
    };
    const error = oneError(run(files), "SR-1");
    assert.match(error, new RegExp(`^SR-1 ${FILE}:2: layer \`zz\``));
  });

  it("US-QS-32 SR-1 a sheet in a file other than its entry's file is not registered there", () => {
    const files = {
      [FILE]: `export function F() { return <LayerSheet id="new" title="N">{null}</LayerSheet>; }`,
    };
    const result = run(files, register([task("new", `${SRC}/other/other.tsx`)]));
    assert.ok(
      result.errors.some((e) => /^SR-1 .*has no entry for/.test(e)),
      result.errors.join("\n"),
    );
    assert.ok(
      result.errors.some((e) => /^SR-8 /.test(e)),
      result.errors.join("\n"),
    );
  });

  it("US-QS-32 SR-1 a read layer that is not in the baseline is reported as a new read layer", () => {
    const files = {
      [FILE]: `export function F() { return <LayerSheet id="info" title="I">{null}</LayerSheet>; }`,
    };
    const error = oneError(run(files), "SR-1");
    assert.match(error, /a read layer may not be added/);
  });

  it("US-QS-32 SR-1 an opener of an id that no entry names is reported", () => {
    const files = {
      [FILE]: `export function F() { return <LayerOpener id="gone">x</LayerOpener>; }`,
    };
    assert.match(oneError(run(files), "SR-1"), /is opened here, but no entry/);
  });

  it("US-QS-32 SR-2 an id that cannot be read is reported with its file and line", () => {
    const files = {
      [FILE]: `export function F() { return <LayerSheet id={pick()} title="P">{null}</LayerSheet>; }\nfunction pick() { return window.location.hash; }`,
    };
    const result = run(files, register([task("new")]));
    assert.ok(
      result.errors.some((e) =>
        new RegExp(`^SR-2 ${FILE}:1: the id \`pick\\(\\)\` cannot be read statically`).test(e),
      ),
      result.errors.join("\n"),
    );
  });

  it("US-QS-32 SR-2 a dynamic declaration gives the ids of an unreadable id, and each id must be an entry", () => {
    const files = {
      [FILE]: `export function F() { return <LayerSheet id={pick()} title="P">{null}</LayerSheet>; }\nfunction pick() { return window.location.hash; }`,
    };
    const dynamic = [
      { file: FILE, expression: "pick()", ids: ["new"], reason: "the address names it" },
    ];
    assert.deepEqual(run(files, register([task("new")], { dynamic })).errors, []);
    const broken = [{ file: FILE, expression: "pick()", ids: ["absent"], reason: "x" }];
    const result = run(files, register([task("new")], { dynamic: broken }));
    assert.ok(
      result.errors.some((e) => /SR-10 .*id absent is in neither/.test(e)),
      result.errors.join("\n"),
    );
  });

  it("US-QS-32 a dynamic declaration that names no site is stale (SR-10)", () => {
    const files = {
      [FILE]: `export function F() { return <LayerSheet id="new" title="N">{null}</LayerSheet>; }`,
    };
    const dynamic = [{ file: FILE, expression: "nothing", ids: ["new"], reason: "x" }];
    assert.match(
      oneError(run(files, register([task("new")], { dynamic })), "SR-10"),
      /no layer site has this expression/,
    );
  });

  it("US-QS-32 a family prefix resolves a helper that returns a template (plantLayerId)", () => {
    const files = {
      [FILE]:
        'const plantLayerId = (id: string) => `plant-${id}`;\nexport function F({ card }) { return <LayerSheet id={plantLayerId(card.id)} title="P">{null}</LayerSheet>; }',
    };
    assert.deepEqual(run(files, register([task("plant-*")])).errors, []);
  });

  it("US-QS-32 a constant imported from another web file resolves to its id", () => {
    const files = {
      [`${SRC}/feature/const.ts`]: 'export const ARCHIVE = "archive";',
      [FILE]: `import { ARCHIVE } from "@/feature/const";\nexport function F() { return <LayerSheet id={ARCHIVE} title="A">{null}</LayerSheet>; }`,
    };
    assert.deepEqual(run(files, register([task("archive")])).errors, []);
  });

  it("US-QS-32 a ternary gives both ids, and each must be an entry", () => {
    const files = {
      [FILE]: `export function F({ flag }) { return <LayerSheet id={flag ? "a" : "b"} title="A">{null}</LayerSheet>; }`,
    };
    assert.match(oneError(run(files, register([task("a")])), "SR-1"), /layer `b`/);
    assert.deepEqual(run(files, register([task("a"), task("b")])).errors, []);
  });

  it("US-QS-32 a prop forwarded through a JSX attribute resolves at the rendering place", () => {
    const files = {
      [FILE]: `export function Row(props: { id: string }) { return <LayerOpener id={props.id}>x</LayerOpener>; }\nexport function Page() { return <><Row id="new" /><LayerSheet id="new" title="N">{null}</LayerSheet></>; }`,
    };
    assert.deepEqual(run(files, register([task("new")])).errors, []);
  });

  it("US-QS-32 a field of each element of a mapped list resolves to its id (settings layers)", () => {
    const files = {
      [FILE]: `const LAYERS = [{ id: "a", title: "A" }, { id: "b", title: "B" }];\nexport function F() { return <>{LAYERS.map((l) => <LayerSheet key={l.id} id={l.id} title={l.title}>{null}</LayerSheet>)}</>; }`,
    };
    assert.deepEqual(run(files, register([task("a"), task("b")])).errors, []);
  });

  it("US-QS-32 a destructured local (const { id } = props) resolves through the props", () => {
    const files = {
      [FILE]: `export function Layer(props: { id: string }) { const { id } = props; return <LayerSheet id={id} title="L">{null}</LayerSheet>; }\nexport function Page() { return <Layer id="new" />; }`,
    };
    assert.deepEqual(run(files, register([task("new")])).errors, []);
  });

  it("US-QS-32 test files, stories and declarations are not product sources", () => {
    assert.equal(isProductSource(FILE), true);
    assert.equal(isProductSource(FILE.replace(".tsx", ".test.tsx")), false);
    assert.equal(isProductSource(FILE.replace(".tsx", ".stories.tsx")), false);
    assert.equal(isProductSource(`${SRC}/app/stories/harness/screen-story.tsx`), false);
    assert.equal(isProductSource(`${SRC}/types/layer.d.ts`), false);
  });
});

describe("US-QS-32 sheet register: a task sheet holds no other layer (SR-3)", () => {
  const withOpener = `export function F() { return <LayerSheet id="new" title="N"><LayerOpener id="old">Alt</LayerOpener></LayerSheet>; }\nexport function G() { return <LayerSheet id="old" title="Alt">{null}</LayerSheet>; }`;
  const base = baseline([read("old")]);

  it("US-QS-32 SR-3 a task sheet that renders a LayerOpener is reported (SG-NAV-05)", () => {
    const error = oneError(run({ [FILE]: withOpener }, register([task("new")]), base), "SR-3");
    assert.match(error, /renders a LayerOpener/);
  });

  it("US-QS-32 SR-3 a task sheet that calls useLayer of another id is reported, also in a rendered component", () => {
    const files = {
      [FILE]: `export function F() { return <LayerSheet id="new" title="N"><Inner /></LayerSheet>; }\nfunction Inner() { const { openLayer } = useLayer("old"); return null; }\nexport function G() { return <LayerSheet id="old" title="Alt">{null}</LayerSheet>; }`,
    };
    const error = oneError(run(files, register([task("new")]), base), "SR-3");
    assert.match(
      error,
      new RegExp(`^SR-3 ${FILE}:2: task sheet new calls useLayer of another layer`),
    );
  });

  it("US-QS-32 SR-3 a task sheet that writes another ?sheet= address is reported (SG-SHEET-01)", () => {
    const files = {
      [FILE]: `export function F() { return <LayerSheet id="new" title="N"><Btn /></LayerSheet>; }\nfunction Btn() { const [, setParams] = useSearchParams(); return <button onClick={() => setParams({ sheet: "old" })} />; }\nexport function G() { return <LayerSheet id="old" title="Alt">{null}</LayerSheet>; }`,
    };
    const error = oneError(run(files, register([task("new")]), base), "SR-3");
    assert.match(error, /^SR-3 .*:2: task sheet new writes the \?sheet= address/);
  });

  it("US-QS-32 SR-3 a navigation call with the sheet address is reported (SG-SHEET-01)", () => {
    const files = {
      [FILE]: `export function F() { return <LayerSheet id="new" title="N"><button onClick={() => next.set("sheet", "old")}>x</button></LayerSheet>; }\nexport function G() { return <LayerSheet id="old" title="Alt">{null}</LayerSheet>; }`,
    };
    const error = oneError(run(files, register([task("new")]), base), "SR-3");
    assert.match(error, /navigates to another \?sheet= address/);
  });

  it("US-QS-32 SR-3 a task sheet that renders a sheet of another layer is reported", () => {
    const files = {
      [FILE]: `export function F() { return <LayerSheet id="new" title="N"><LayerSheet id="old" title="Alt">{null}</LayerSheet></LayerSheet>; }`,
    };
    const result = run(files, register([task("new")]), base);
    assert.ok(
      result.errors.some((e) => /^SR-3 .*renders a LayerSheet/.test(e)),
      result.errors.join("\n"),
    );
  });

  it("US-QS-32 SR-3 a counted nested-layer debt allows its count; more is reported, fewer is stale (SR-7)", () => {
    const debt = (count) => ({
      kind: "nested-layer",
      id: "new",
      file: FILE,
      step: "account",
      count,
    });
    assert.deepEqual(
      codes(
        run({ [FILE]: withOpener }, register([task("new")]), baseline([read("old"), debt(1)]))
          .errors,
      ),
      [],
    );
    assert.deepEqual(
      codes(
        run({ [FILE]: withOpener }, register([task("new")]), baseline([read("old"), debt(2)]))
          .errors,
      ),
      ["SR-7"],
    );
    const twice = `${withOpener}\nexport function H() { return <LayerSheet id="new" title="N"><LayerOpener id="old">x</LayerOpener></LayerSheet>; }`;
    assert.ok(
      codes(
        run({ [FILE]: twice }, register([task("new")]), baseline([read("old"), debt(1)])).errors,
      ).includes("SR-3"),
    );
  });
});

describe("US-QS-32 sheet register: links that open in a new tab (SR-4, SR-5)", () => {
  it("US-QS-32 SR-4 target=_blank on a photo that wraps an image is reported (F-0045)", () => {
    const files = {
      [FILE]: `export function F({ state }) { return <a href={state} target="_blank"><img src={state} alt="x" /></a>; }`,
    };
    assert.match(oneError(run(files), "SR-4"), /a photo or an image \(F-0045\)/);
  });

  it("US-QS-32 SR-4 a photo link listed as debt in the baseline passes; the debt is stale once the link is gone", () => {
    const files = {
      [FILE]: `export function F({ state }) { return <a href={state} target="_blank"><img src={state} alt="x" /></a>; }`,
    };
    const debt = { kind: "blank-photo-link", id: "state", file: FILE, step: "foundation" };
    assert.deepEqual(run(files, register(), baseline([debt])).errors, []);
    const gone = { [FILE]: `export function F() { return <p />; }` };
    assert.deepEqual(codes(run(gone, register(), baseline([debt])).errors), ["SR-7"]);
  });

  it("US-QS-32 SR-4 target=_blank on an in-app path is reported (F-0045)", () => {
    const files = {
      [FILE]: `export function F() { return <a href="/collection/plant/1" target="_blank">Pflanze</a>; }`,
    };
    assert.match(oneError(run(files), "SR-4"), /in-app path/);
  });

  it("US-QS-32 SR-5 target=_blank on an external link needs its file in externalLinks with a reason", () => {
    const files = {
      [FILE]: `export function F() { return <a href="https://de.wikipedia.org/wiki/Monstera" target="_blank">W</a>; }`,
    };
    assert.match(oneError(run(files), "SR-5"), /external link/);
    const listed = register([], {
      externalLinks: [{ file: FILE, reason: "a Wikipedia source (external)" }],
    });
    assert.deepEqual(run(files, listed).errors, []);
  });

  it("US-QS-32 SR-12 an externalLinks entry whose file has no new-tab link is stale", () => {
    const files = { [FILE]: `export function F() { return <p />; }` };
    const listed = register([], { externalLinks: [{ file: FILE, reason: "old source" }] });
    assert.deepEqual(codes(run(files, listed).errors), ["SR-12"]);
  });

  it("US-QS-32 SR-4 window.open on a photo address is reported (F-0045)", () => {
    const files = {
      [FILE]: `export function F() { return <button onClick={() => window.open("/photos/1.webp", "_blank")}>x</button>; }`,
    };
    assert.match(oneError(run(files), "SR-4"), /a photo or an image/);
  });

  it("US-QS-32 SR-4 window.open on an in-app path is reported, on an external address it needs the allowlist (F-0045)", () => {
    const inApp = {
      [FILE]: `export function F() { return <button onClick={() => window.open("/collection/plant/1")}>x</button>; }`,
    };
    assert.match(oneError(run(inApp), "SR-4"), /in-app path/);
    const external = {
      [FILE]: `export function F() { return <button onClick={() => window.open("https://de.wikipedia.org/wiki/Aloe")}>x</button>; }`,
    };
    assert.match(oneError(run(external), "SR-5"), /external link/);
  });

  it("US-QS-32 window.open with a named target other than _blank opens no new tab", () => {
    const files = {
      [FILE]: `export function F() { return <button onClick={() => window.open("/photos/1.webp", "_self")}>x</button>; }`,
    };
    assert.deepEqual(run(files).errors, []);
  });

  it("US-QS-32 SR-4 a custom link component with target=_blank is a link (F-0045)", () => {
    const files = {
      [FILE]: `export function F() { return <PhotoLink href="/photos/1.webp" target="_blank">x</PhotoLink>; }`,
    };
    assert.match(oneError(run(files), "SR-4"), /a photo or an image/);
    const external = {
      [FILE]: `export function F() { return <ExternalLink href="https://example.org/a" target="_blank">x</ExternalLink>; }`,
    };
    assert.match(oneError(run(external), "SR-5"), /external link/);
  });

  it("US-QS-32 a photo credit or source component inside a link is no image, the link stays external", () => {
    const files = {
      [FILE]: `export function F() { return <a href="https://commons.example.org/x" target="_blank"><PhotoCredit /></a>; }`,
    };
    assert.match(oneError(run(files), "SR-5"), /external link/);
  });

  it("US-QS-32 a target prop of a component (a figure) is no link", () => {
    const files = { [FILE]: `export function F() { return <Figure target="12 s" />; }` };
    assert.deepEqual(run(files).errors, []);
  });
});

describe("US-QS-32 sheet register: the lists (SR-6 to SR-10)", () => {
  const files = {
    [FILE]: `export function F() { return <LayerSheet id="new" title="N">{null}</LayerSheet>; }`,
  };

  it("US-QS-32 SR-6 maxEntries is the exact count of the baseline (it only shrinks)", () => {
    const result = run(files, register([task("new")]), baseline([read("info")], { maxEntries: 3 }));
    assert.ok(
      result.errors.some((e) => /^SR-6 /.test(e)),
      result.errors.join("\n"),
    );
  });

  it("US-QS-32 SR-7 a baseline entry that no sheet renders is stale", () => {
    const result = run(files, register([task("new")]), baseline([read("gone")]));
    assert.ok(
      result.errors.some((e) => /^SR-7 baseline gone/.test(e)),
      result.errors.join("\n"),
    );
  });

  it("US-QS-32 SR-8 a register entry without its sheet is stale", () => {
    const result = run(
      { [FILE]: `export function F() { return <p />; }` },
      register([task("new")]),
    );
    assert.ok(
      result.errors.some((e) => /^SR-8 /.test(e)),
      result.errors.join("\n"),
    );
  });

  it("US-QS-32 SR-9 a read layer is refused in the register and a task needs its control that ends it", () => {
    const readInRegister = run(files, register([task("new", FILE, "read")]));
    assert.ok(readInRegister.errors.some((e) => /^SR-9 .*a read layer is not registered/.test(e)));
    const noEnd = register([{ ...task("new"), endsWith: "" }]);
    assert.ok(run(files, noEnd).errors.some((e) => /^SR-9 .*endsWith/.test(e)));
  });

  it("US-QS-32 SR-9 a baseline entry needs an FX-41 step from the list", () => {
    const bad = baseline([{ kind: "layer", id: "new", file: FILE, step: "somewhere" }]);
    assert.ok(
      run(files, register([task("new")]), bad).errors.some((e) =>
        /^SR-9 baseline entries\[0\]: step/.test(e),
      ),
    );
  });

  it("US-QS-32 SR-10 an entry listed twice (same id and file) is reported", () => {
    const result = run(files, register([task("new"), task("new")]));
    assert.ok(
      result.errors.some((e) => /^SR-10 .*listed twice/.test(e)),
      result.errors.join("\n"),
    );
  });

  it("US-QS-32 a baseline that the stale entries shrink is rewritten without them (--write)", () => {
    const base = baseline([read("gone"), read("info")], { maxEntries: 2 });
    const shrunk = shrunkBaseline(base, [`layer\u0000gone\u0000${FILE}`]);
    assert.equal(shrunk.maxEntries, 1);
    assert.deepEqual(
      shrunk.entries.map((e) => e.id),
      ["info"],
    );
  });
});
