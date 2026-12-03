// Links that open in a new tab (F-0045, issue 2748): every element with `target="_blank"`. A photo or an image opens in the
// app's own viewer, never in a new tab. An in-app path opens in place. An external source (Wikipedia, GBIF, a shop) may open
// in a new tab only when its file is listed with a reason in the register (`externalLinks`). A photo that already opens so
// is listed as debt in the baseline (`blank-photo-link`), which only shrinks.
import ts from "typescript";
import { valuesOf } from "./reader/sheet-register-eval.mjs";
import { lineOf } from "./sheet-register-sites.mjs";

// A photo or image address: a path with a photo or image folder, or an image file name.
const PHOTO_PATH =
  /(^|\/)(photos?|fotos?|images?|bilder?)(\/|$)|\.(jpe?g|png|webp|gif|avif)(\?|#|$)/i;

const isTextValue = (v) => v.t === "str" || v.t === "pre";
const isInApp = (v) => isTextValue(v) && v.v.startsWith("/") && !v.v.startsWith("//");
const attrOf = (el, name) =>
  el.attributes.properties.find((p) => ts.isJsxAttribute(p) && p.name.text === name);

// The values of an attribute; none when it is not written.
function attrValues(el, name, cx) {
  const attr = attrOf(el, name);
  return attr?.initializer ? valuesOf(attr.initializer, cx) : [];
}

// The source text of an attribute value without its braces, as the baseline names it (`state` for `href={state}`).
function exprOf(el, name) {
  const attr = attrOf(el, name);
  const init = attr?.initializer;
  if (!init) return "";
  return ts.isJsxExpression(init) && init.expression ? init.expression.getText() : init.getText();
}

// Whether an element renders an image itself: an `img`, or a component whose name names a photo, inside it.
function wrapsImage(opening) {
  const parent = opening.parent;
  if (!ts.isJsxElement(parent)) return false;
  let found = false;
  const visit = (node) => {
    if (found) return;
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const tag = ts.isIdentifier(node.tagName) ? node.tagName.text : "";
      // A credit or a source line of a photo is no image (a link to its source is an external link).
      if (tag === "img" || (/Photo/.test(tag) && !/(Credit|Source)/.test(tag))) found = true;
    }
    ts.forEachChild(node, visit);
  };
  visit(parent);
  return found;
}

// The kind of a link: a photo (it wraps an image or its address names one), an in-app path, or an external one.
function kindOf(opening, hrefs) {
  const photoAddress = hrefs.some((v) => isTextValue(v) && PHOTO_PATH.test(v.v));
  if (wrapsImage(opening) || photoAddress) return "photo";
  if (hrefs.some(isInApp)) return "in-app";
  return "external";
}

// The elements that open an address: an anchor, an area, a form, and the router's links. A `target` prop of another component
// (a figure's target value) is no link.
// A custom link component (`ExternalLink`, `PhotoLink`, any name ending in `Link`) is a link too (issue 2748, F-0045).
const LINK_TAGS = new Set(["a", "area", "form"]);
const isLinkTag = (opening) =>
  ts.isIdentifier(opening.tagName) &&
  (LINK_TAGS.has(opening.tagName.text) || /Link$/.test(opening.tagName.text));

// The link of one element, or null when it does not open in a new tab. A target that cannot be read is a link of its own kind.
function linkOf(opening, cx) {
  if (!isLinkTag(opening)) return null;
  const targets = attrValues(opening, "target", cx);
  const blank = targets.some((v) => v.t === "str" && v.v === "_blank");
  const unreadable = attrOf(opening, "target") !== undefined && targets.some((v) => v.t === "unk");
  if (!blank && !unreadable) return null;
  const hrefs = attrValues(opening, "href", cx);
  return {
    rel: opening.getSourceFile().fileName,
    line: lineOf(opening),
    expr: exprOf(opening, "href"),
    kind: blank ? kindOf(opening, hrefs) : "unknown-target",
  };
}

// A `window.open(address, ...)` call opens a new tab or window (F-0045, issue 2748). Its first argument is the address;
// the kind follows the same rule as a link (no element, so an image is told by the address only).
function openCallOf(node, cx) {
  const callee = node.expression;
  const isOpen =
    ts.isPropertyAccessExpression(callee) &&
    callee.name.text === "open" &&
    ts.isIdentifier(callee.expression) &&
    (callee.expression.text === "window" || callee.expression.text === "globalThis");
  if (!isOpen) return null;
  // A named target other than `_blank` (`_self`, `_top`, a window name) opens in place or in a named window: no new tab.
  const target = node.arguments[1];
  if (target && ts.isStringLiteralLike(target) && target.text !== "_blank") return null;
  const arg = node.arguments[0];
  const hrefs = arg ? valuesOf(arg, cx) : [];
  const photo = hrefs.some((v) => isTextValue(v) && PHOTO_PATH.test(v.v));
  const kind = photo ? "photo" : hrefs.some(isInApp) ? "in-app" : "external";
  return {
    rel: node.getSourceFile().fileName,
    line: lineOf(node),
    expr: arg ? arg.getText() : "",
    kind,
  };
}

/** Every element or `window.open` call of the web app that opens in a new tab (or whose target cannot be read), in file order. */
export function blankLinks(index, cx) {
  const links = [];
  const visit = (node) => {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const link = linkOf(node, cx);
      if (link) links.push(link);
    }
    if (ts.isCallExpression(node)) {
      const call = openCallOf(node, cx);
      if (call) links.push(call);
    }
    ts.forEachChild(node, visit);
  };
  for (const sf of index.files.values()) visit(sf);
  return links;
}

// The error of one link (SR-4, SR-5), and the debt or the allowlist entry that it uses (`used`).
function linkError(link, photoDebt, external, used) {
  const at = `${link.rel}:${link.line}`;
  if (link.kind === "unknown-target") {
    return [
      `SR-5 ${at}: the target cannot be read statically: write the value, or list the file in sheet-register.json externalLinks with a reason`,
    ];
  }
  if (link.kind === "photo") {
    const debt = photoDebt.find((e) => e.file === link.rel && e.id === link.expr);
    if (debt) {
      used.photo.add(debt);
      return [];
    }
    return [
      `SR-4 ${at}: target="_blank" on a photo or an image (F-0045): an in-app photo opens in the app's viewer, not in a new tab`,
    ];
  }
  if (link.kind === "in-app")
    return [`SR-4 ${at}: target="_blank" on an in-app path (F-0045): it opens in place`];
  if (external.has(link.rel)) {
    used.external.add(link.rel);
    return [];
  }
  return [
    `SR-5 ${at}: target="_blank" on an external link: list the file in sheet-register.json externalLinks with a reason`,
  ];
}

/** The errors of the links, and of the debt and the allowlist entries that no link uses (SR-7, SR-12). */
export function linkErrors(links, register, baseline, used) {
  const photoDebt = baseline.entries.filter((e) => e.kind === "blank-photo-link");
  const external = new Set(register.externalLinks.map((e) => e.file));
  const errors = links.flatMap((link) => linkError(link, photoDebt, external, used));
  for (const e of photoDebt) {
    if (!used.photo.has(e))
      errors.push(
        `SR-7 baseline blank-photo-link ${e.id} (${e.file}): the photo link is gone: remove the debt entry`,
      );
  }
  for (const file of external) {
    if (!used.external.has(file))
      errors.push(
        `SR-12 sheet-register.json externalLinks ${file}: no link there opens in a new tab: remove the entry`,
      );
  }
  return errors;
}
