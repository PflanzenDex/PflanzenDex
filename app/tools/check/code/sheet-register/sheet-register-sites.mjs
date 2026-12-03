// The layer sites of the web app (FX-41, issue 2748): every `useLayer(…)` call and every `<LayerSheet>`, `<LayerOpener>` and
// `<LayerPart>` with its `id`, each with the values of that id (see sheet-register-eval.mjs). The layer folder is no site:
// its own calls only forward the ids of the sites (layer-sheet.tsx, layer-part.tsx).
import ts from "typescript";
import { valuesOf } from "./reader/sheet-register-eval.mjs";
import { unk } from "./reader/sheet-register-text.mjs";

const LIBRARY = "packages/web/src/shared/patterns/responsive/layer-sheet/";
const LAYER_TAGS = new Set(["LayerSheet", "LayerOpener", "LayerPart"]);
/** The tags that render a layer with content (a sheet): their children are the subtree that the nesting rules read. */
export const SHEET_TAGS = new Set(["LayerSheet", "LayerPart"]);

/** The one-based line of a node. */
export function lineOf(node) {
  const sf = node.getSourceFile();
  return sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
}

/** Whether one value of an id is the id of a register or baseline entry (`id` exact, or `id` ending in `*` for a family). */
export function idMatches(value, id) {
  if (value.t !== "str" && value.t !== "pre") return false;
  if (!id.endsWith("*")) return value.t === "str" && value.v === id;
  return value.v.startsWith(id.slice(0, -1));
}

/** Whether every value of an id (there may be several, a ternary) is the id `id`. */
export const allMatch = (values, id) => values.length > 0 && values.every((v) => idMatches(v, id));

// The source text of an attribute value without its braces (`sheet` for `id={sheet}`), or "" when there is none.
function exprText(init) {
  if (!init) return "";
  return ts.isJsxExpression(init) && init.expression ? init.expression.getText() : init.getText();
}

function idValues(attr, node, cx) {
  if (!attr?.initializer) return [unk(node, "no id attribute")];
  return valuesOf(attr.initializer, cx);
}

function siteFor(node, rel, cx) {
  if (
    ts.isCallExpression(node) &&
    ts.isIdentifier(node.expression) &&
    node.expression.text === "useLayer"
  ) {
    const arg = node.arguments[0];
    const values = arg ? valuesOf(arg, cx) : [unk(node, "useLayer without an id")];
    return { kind: "useLayer", rel, line: lineOf(node), expr: arg ? arg.getText() : "", values };
  }
  const opening = ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node) ? node : null;
  if (!opening || !ts.isIdentifier(opening.tagName) || !LAYER_TAGS.has(opening.tagName.text))
    return null;
  const kind = opening.tagName.text;
  const attr = opening.attributes.properties.find(
    (p) => ts.isJsxAttribute(p) && p.name.text === "id",
  );
  const element = ts.isJsxOpeningElement(opening) ? opening.parent : null;
  return {
    kind,
    rel,
    line: lineOf(opening),
    expr: exprText(attr?.initializer),
    values: idValues(attr, opening, cx),
    element,
  };
}

/** Every layer site of the web app, in file order. `cx` is the evaluation context of the index. */
export function layerSites(index, cx) {
  const sites = [];
  const visit = (rel, node) => {
    const site = siteFor(node, rel, cx);
    if (site) sites.push(site);
    ts.forEachChild(node, (child) => visit(rel, child));
  };
  for (const [rel, sf] of index.files) if (!rel.startsWith(LIBRARY)) visit(rel, sf);
  return sites;
}
