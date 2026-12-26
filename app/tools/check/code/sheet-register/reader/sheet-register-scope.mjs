// Bindings of the web app for the layer-id reader (FX-41, issue 2748): what a name refers to (a declaration, an import, a
// parameter, a loop or a map callback), the declaration of a function, its returned expressions, and the call sites of a
// component or a helper (the JSX elements and calls that name it). Syntax only; no type checker.
import ts from "typescript";
import { importOf } from "./sheet-register-sources.mjs";

const isFunctionLike = (n) =>
  ts.isArrowFunction(n) ||
  ts.isFunctionExpression(n) ||
  ts.isFunctionDeclaration(n) ||
  ts.isMethodDeclaration(n);

// The element of a destructuring pattern that binds `name`, or undefined.
function boundElement(pattern, name) {
  return pattern.elements.find((e) => ts.isIdentifier(e.name) && e.name.text === name);
}

// The first parameter of `list.map((x) => …)` or `list.map(({ x }) => …)`: its values are the elements of `list`.
function callbackHit(fn, name) {
  const call = fn.parent;
  const isMap =
    ts.isArrowFunction(fn) &&
    call !== undefined &&
    ts.isCallExpression(call) &&
    ts.isPropertyAccessExpression(call.expression) &&
    call.expression.name.text === "map" &&
    call.arguments[0] === fn;
  const first = fn.parameters[0];
  if (!isMap || !first) return null;
  if (ts.isIdentifier(first.name) && first.name.text === name) return { kind: "callback", call };
  if (!ts.isObjectBindingPattern(first.name)) return null;
  const element = boundElement(first.name, name);
  return element ? { kind: "callback", call, element } : null;
}

// The parameter `name` of a function: a plain one, or a property of a destructured one (`element`).
function paramHit(fn, name) {
  for (const param of fn.parameters) {
    if (ts.isIdentifier(param.name) && param.name.text === name)
      return { kind: "param", fn, param };
    if (!ts.isObjectBindingPattern(param.name)) continue;
    const element = boundElement(param.name, name);
    if (element) return { kind: "param", fn, param, element };
  }
  return null;
}

// A declaration of a block or the file under `name`: `const x = …` (decl), `const { x } = …` (decl with element).
function declHit(statements, name) {
  for (const st of statements) {
    if (ts.isFunctionDeclaration(st) && st.name?.text === name) return { kind: "decl", node: st };
    if (!ts.isVariableStatement(st)) continue;
    for (const d of st.declarationList.declarations) {
      if (ts.isIdentifier(d.name) && d.name.text === name) return { kind: "decl", node: d };
      if (ts.isObjectBindingPattern(d.name)) {
        const element = boundElement(d.name, name);
        if (element) return { kind: "decl", node: d, element };
      }
    }
  }
  return null;
}

// What one scope (a block, the file, a function, a `for of`) declares under `name`, or null.
function scopeHit(at, name) {
  if (ts.isBlock(at) || ts.isSourceFile(at) || ts.isModuleBlock(at)) {
    const hit = declHit(at.statements, name);
    if (hit || !ts.isSourceFile(at)) return hit;
    const imp = importOf(at, name);
    return imp ? { kind: "import", from: at.fileName, ...imp } : null;
  }
  if (isFunctionLike(at)) return callbackHit(at, name) ?? paramHit(at, name);
  const loop = ts.isForOfStatement(at) && ts.isVariableDeclarationList(at.initializer);
  if (
    loop &&
    at.initializer.declarations.some((d) => ts.isIdentifier(d.name) && d.name.text === name)
  )
    return { kind: "loop", stmt: at };
  return null;
}

/** What the identifier `node` refers to, walking its scopes outwards: a declaration, an import, a parameter, a loop. */
export function lookupName(node) {
  for (let at = node.parent; at; at = at.parent) {
    const hit = scopeHit(at, node.text);
    if (hit) return hit;
  }
  return null;
}

/** The declaration node (a variable or a function declaration) that a binding stands for, or null. */
export function declOfBinding(b, index) {
  if (b?.kind === "decl") return b.node;
  if (b?.kind !== "import") return null;
  const rel = index.resolveModule(b.from, b.spec);
  return rel ? (index.exportedDecl(rel, b.name)?.node ?? null) : null;
}

/** The declaration node of a function: the function itself, or the variable that holds an arrow function. */
export const declOf = (fn) => (ts.isFunctionDeclaration(fn) ? fn : fn.parent);

/** The function of a declaration (a function, or a variable that holds one), or null. */
export function fnOf(decl) {
  if (ts.isFunctionDeclaration(decl)) return decl;
  const init = decl.initializer;
  return init && (ts.isArrowFunction(init) || ts.isFunctionExpression(init)) ? init : null;
}

/** The expressions a function returns: its body when it is an expression, else its top-level return statements. */
export function returnExprs(fn) {
  if (!ts.isBlock(fn.body)) return [fn.body];
  return fn.body.statements
    .filter(ts.isReturnStatement)
    .map((s) => s.expression)
    .filter((e) => e !== undefined);
}

// Every call site in the web app by the name it calls: the rendered components (JSX) and the helper calls. Built once.
function callIndex(index) {
  if (index.callIndex) return index.callIndex;
  const jsx = new Map();
  const calls = new Map();
  const add = (map, name, node) => {
    if (!map.has(name)) map.set(name, []);
    map.get(name).push(node);
  };
  const visit = (node) => {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      if (ts.isIdentifier(node.tagName)) add(jsx, node.tagName.text, node);
    } else if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
      add(calls, node.expression.text, node);
    }
    ts.forEachChild(node, visit);
  };
  for (const sf of index.files.values()) visit(sf);
  index.callIndex = { jsx, calls };
  return index.callIndex;
}

/**
 * The call sites (rendered elements and helper calls) of the declaration `decl`, found by the name they use and then by the
 * binding that name resolves to, so a same-named component elsewhere is no call site.
 */
export function callSitesOf(decl, cx) {
  if (!cx.sites) cx.sites = new Map();
  if (cx.sites.has(decl)) return cx.sites.get(decl);
  const name = decl.name?.text;
  const { jsx, calls } = callIndex(cx.index);
  const candidates = [...(jsx.get(name) ?? []), ...(calls.get(name) ?? [])];
  const sites = candidates.filter((site) => {
    const tag = ts.isCallExpression(site) ? site.expression : site.tagName;
    return declOfBinding(lookupName(tag), cx.index) === decl;
  });
  cx.sites.set(decl, sites);
  return sites;
}
