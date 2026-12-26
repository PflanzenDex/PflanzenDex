// A distance between blocks comes from a layout part, not from a class (SG-SHAPE-07, SG-FORM-01, issue 3121). The rule
// reads every string and template string of a page source, so a class held in a constant or in cn()/cva() counts too.
//
// It reports gap-*, space-x-*, space-y-*, m-*, mt-*, mb-*, my-* (also negative, with a variant such as `sm:`, and the
// arbitrary properties [gap:…] and [margin…]). It leaves:
//   - padding: the inset of one box, not a distance between two blocks (SG-SHAPE-08);
//   - 0 and auto (mb-0, mt-auto): they remove a browser default or push a block, they set no distance;
//   - horizontal margins (ml-, mr-, mx-): in a page they align a control or a word, they do not separate blocks;
//   - gap and space inside one control or one line (its icon and its text): a control (Button, a, label, …) without
//     flex-col or grid, or an inline-flex/inline-grid line that does not wrap. A margin is never left.
//
// The places still to convert are in config/gates/baselines/hooks-baseline.json (ESLint bulk suppressions). It is a
// temporary work list, not a list of exceptions: all of them get converted (owner decision 2026-12-22), then the
// entries are gone and only the rule stays. The list only shrinks: more in a listed file, one in another file and an
// entry that is higher than the file's count all fail (`pnpm exec eslint --prune-suppressions` lowers it).

const DISTANCE = /^-?(?:gap(?:-[xy])?|space-[xy]|m[tby]?)-(.+)$/;
const ARBITRARY = /(?:^|:)!?\[(?:gap|row-gap|column-gap|margin(?:-top|-bottom|-block)?):/;
// A step of the scale, `px` or an arbitrary value; not 0, auto or reverse.
const VALUE = /^(?:[1-9][0-9.]*|0\.[0-9]+|px|\[.*\]|\(.*\))$/;
const INLINE_CLASS = /^inline-(?:flex|grid)$/;
const BLOCK_CLASS = /^(?:flex-col|flex-col-reverse|grid|block)$/;
const CONTROLS = new Set([
  "Button",
  "button",
  "a",
  "Link",
  "label",
  "summary",
  "DisclosureSummary",
]);

// The utility of a class without its variants and the important mark: `[&>*]:!mt-2` gives `mt-2`.
function utility(token) {
  const flat = token.replace(/\[[^\]]*\]|\([^)]*\)/g, "[]");
  return flat
    .slice(flat.lastIndexOf(":") + 1)
    .replace(/^!/, "")
    .replace(/!$/, "");
}

// Whether the classes lay out the inside of one control or one line.
function isOneLine(names, element) {
  if (names.some((name) => BLOCK_CLASS.test(name))) return false;
  if (CONTROLS.has(element)) return true;
  return names.some((name) => INLINE_CLASS.test(name)) && !names.includes("flex-wrap");
}

export function handSetDistances(text, element = "") {
  const tokens = text.split(/\s+/).filter(Boolean);
  const names = tokens.map(utility);
  const oneLine = isOneLine(names, element);
  return tokens.filter((token, i) => {
    if (ARBITRARY.test(token)) return true;
    const value = DISTANCE.exec(names[i])?.[1];
    if (!value || !VALUE.test(value)) return false;
    return !oneLine || /^-?m[tby]?-/.test(names[i]);
  });
}

// The JSX attribute that holds the string, or null outside JSX.
function attributeOf(node) {
  for (let up = node.parent; up; up = up.parent) if (up.type === "JSXAttribute") return up;
  return null;
}

const noHandSetDistance = {
  meta: {
    type: "problem",
    docs: { description: "Distances between blocks come from the layout parts" },
    schema: [],
    messages: {
      distance:
        "{{token}}: a page sets no distance between blocks (SG-SHAPE-07, issue 3121). Drop the class and use a part " +
        "of shared/patterns: PageSections (sections of a page, 24 px), Section (heading and content, 8 px), Stack " +
        "(fields and parts of a group, 12 px; dense 8 px), ControlRow (buttons and chips, 8 px), TextPair (lines of " +
        "text that belong together, 4 px), MetaLine (values side by side, 8 px across, 4 px between lines), Columns " +
        "(card, field and term grids), GroupedList (rows). An icon and its text are one inline-flex line. Examples: " +
        "docs/guides/reference/layout-parts.md. If no part fits, change a part in shared/, never one page. The " +
        "entries in hooks-baseline.json are work left, not exceptions.",
    },
  },
  create(context) {
    const check = (node, text) => {
      const attribute = attributeOf(node);
      // Another attribute (id, aria-label, …) holds no class list.
      if (attribute && !/class/i.test(String(attribute.name.name))) return;
      const element = attribute?.parent.name.name ?? "";
      for (const token of handSetDistances(text, element))
        context.report({ node, messageId: "distance", data: { token } });
    };
    return {
      Literal(node) {
        if (typeof node.value === "string") check(node, node.value);
      },
      TemplateElement(node) {
        check(node, node.value.cooked ?? "");
      },
    };
  },
};

const plugin = { rules: { "no-hand-set-distance": noHandSetDistance } };

export const RULE = "layout/no-hand-set-distance";

// The config block of eslint.config.js: every web source outside shared/ (the parts live there), without the files that
// `ignores` names (tests, stories and the story harness).
export const layoutDistanceConfig = (ignores) => ({
  files: ["packages/web/src/**/*.ts", "packages/web/src/**/*.tsx"],
  ignores: [...ignores, "packages/web/src/shared/**"],
  plugins: { layout: plugin },
  rules: { [RULE]: "error" },
});

export default plugin;
