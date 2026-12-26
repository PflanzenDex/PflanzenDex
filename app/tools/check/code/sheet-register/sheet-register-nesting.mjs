// What a task sheet may not contain (FX-41, issue 2748; SG-SHEET-01 one sheet at a time, SG-NAV-05 no hierarchy in a modal):
// a LayerOpener, a sheet, a layer of another id, or an address of another sheet. The subtree is the sheet's children and
// its attributes (the primary and top actions). The components that the subtree renders are followed through their
// declarations in the web app, so a control that opens a layer deeper in the tree is found too. The layer folder itself is
// not followed: its own calls forward the ids of the sheets (see sheet-register-sites.mjs).
import ts from "typescript";
import { valuesOf } from "./reader/sheet-register-eval.mjs";
import { declOfBinding, lookupName } from "./reader/sheet-register-scope.mjs";
import { allMatch, lineOf, SHEET_TAGS } from "./sheet-register-sites.mjs";

const LIBRARY = "packages/web/src/shared/patterns/responsive/layer-sheet/";
const NAVIGATION = new Set(["navigate", "setParams", "setSearchParams", "set", "append"]);
const FOLLOW_LIMIT = 400;

const finding = (node, why) => ({ rel: node.getSourceFile().fileName, line: lineOf(node), why });

const isOpening = (node) => ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node);
const tagOf = (node) => (ts.isIdentifier(node.tagName) ? node.tagName.text : null);

// The root to read for a rendered component: its function body (a variable) or the function itself; null when the tag is
// no component of the web app, or of the layer folder.
function rootOfTag(node, cx) {
  if (!ts.isIdentifier(node.tagName)) return null;
  const decl = declOfBinding(lookupName(node.tagName), cx.index);
  if (!decl || decl.getSourceFile().fileName.startsWith(LIBRARY)) return null;
  return ts.isVariableDeclaration(decl) ? (decl.initializer ?? null) : decl;
}

// A rendered element: a layer tag is a finding; another component is followed (its root goes on the stack).
function jsxFinding(node, cx, state) {
  const tag = tagOf(node);
  if (tag === "LayerOpener")
    return finding(node, "renders a LayerOpener: a task sheet opens no other layer (SG-NAV-05)");
  if (SHEET_TAGS.has(tag))
    return finding(node, `renders a ${tag}: one sheet at a time (SG-SHEET-01)`);
  const root = rootOfTag(node, cx);
  if (root && !state.seen.has(root)) state.roots.push(root);
  return null;
}

// A useLayer call of another id than the sheet's own.
function useLayerFinding(node, own, cx) {
  if (!ts.isIdentifier(node.expression) || node.expression.text !== "useLayer") return null;
  const arg = node.arguments[0];
  const values = arg ? valuesOf(arg, cx) : [];
  if (allMatch(values, own)) return null;
  return finding(
    node,
    `calls useLayer of another layer (${arg?.getText() ?? "no id"}): one sheet at a time (SG-SHEET-01)`,
  );
}

// A write of the `sheet` address of another layer: a `sheet:` key, or a navigation call with the address.
function addressFinding(node) {
  if (ts.isPropertyAssignment(node) && ts.isIdentifier(node.name) && node.name.text === "sheet") {
    return finding(node, "writes the ?sheet= address of another layer (SG-SHEET-01)");
  }
  if (!ts.isCallExpression(node)) return null;
  const callee = node.expression;
  const name = ts.isIdentifier(callee)
    ? callee.text
    : ts.isPropertyAccessExpression(callee)
      ? callee.name.text
      : "";
  const writes = node.arguments.some(
    (a) =>
      (ts.isStringLiteral(a) && a.text === "sheet") || (ts.isIdentifier(a) && a.text === "PARAM"),
  );
  return NAVIGATION.has(name) && writes
    ? finding(node, "navigates to another ?sheet= address (SG-SHEET-01)")
    : null;
}

// The findings of one task sheet: `element` is its JSX element (LayerSheet or LayerPart), `own` the id of its entry.
export function nestingFindings(element, own, cx) {
  const found = [];
  const state = {
    seen: new Set(),
    roots: [...element.children, ...element.openingElement.attributes.properties],
  };
  while (state.roots.length > 0) {
    const root = state.roots.pop();
    if (state.seen.has(root)) continue;
    state.seen.add(root);
    if (state.seen.size > FOLLOW_LIMIT) {
      found.push(
        finding(element, `the subtree is too large to read (more than ${FOLLOW_LIMIT} parts)`),
      );
      break;
    }
    const visit = (node) => {
      const hits = [
        isOpening(node) ? jsxFinding(node, cx, state) : null,
        ts.isCallExpression(node) ? useLayerFinding(node, own, cx) : null,
        addressFinding(node),
      ];
      found.push(...hits.filter(Boolean));
      ts.forEachChild(node, visit);
    };
    visit(root);
  }
  return found;
}
