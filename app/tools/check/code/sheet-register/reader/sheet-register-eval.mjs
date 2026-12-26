// Static values of the expressions that name a layer (FX-41, issue 2748). The values are described in sheet-register-text.mjs;
// this module dispatches on the syntax: identifiers (through the scopes, sheet-register-scope.mjs), properties and indexes
// (sheet-register-props.mjs), helper calls (their returned expressions, read with the arguments as values), and the literals.
// The props of a component are read at each place that renders it, and the parameters of a helper at each place that calls
// it. An unknown value fails the check (a `dynamic` declaration names it), it is never skipped.
import ts from "typescript";
import { indexValues, propValues } from "./sheet-register-props.mjs";
import {
  callSitesOf,
  declOfBinding,
  declOf,
  fnOf,
  lookupName,
  returnExprs,
} from "./sheet-register-scope.mjs";
import { concat, str, unk } from "./sheet-register-text.mjs";

const MAX_DEPTH = 24;
const WRAPPERS = [
  ts.isParenthesizedExpression,
  ts.isAsExpression,
  ts.isNonNullExpression,
  ts.isSatisfiesExpression,
];

/** The values of an expression. `env` maps the parameters of a helper being read to their values (its arguments). */
export function valuesOf(node, cx, env = null, depth = 0) {
  if (depth > MAX_DEPTH) return [unk(node, "the chain of values is too long")];
  const next = depth + 1;
  const sub = { cx, env, depth: next, go: (n) => valuesOf(n, cx, env, next) };
  if (ts.isIdentifier(node)) return identValues(node, sub);
  if (ts.isPropertyAccessExpression(node))
    return propValues(sub.go(node.expression), node.name.text, node, sub);
  if (ts.isElementAccessExpression(node)) return indexValues(node, sub);
  if (ts.isCallExpression(node)) return callValues(node, sub);
  return shapeValues(node, sub);
}

// Literals, templates, `+`, conditionals, object and array literals, and the wrappers that change no value.
function shapeValues(node, sub) {
  const go = sub.go;
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return [str(node.text)];
  if (ts.isTemplateExpression(node)) {
    const spans = node.templateSpans.flatMap((s) => [go(s.expression), [str(s.literal.text)]]);
    return concat(node, [[str(node.head.text)], ...spans]);
  }
  if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken) {
    return concat(node, [go(node.left), go(node.right)]);
  }
  if (ts.isConditionalExpression(node)) return [...go(node.whenTrue), ...go(node.whenFalse)];
  if (ts.isJsxExpression(node))
    return node.expression ? go(node.expression) : [unk(node, "an empty expression")];
  if (ts.isObjectLiteralExpression(node)) return [{ t: "obj", node }];
  if (ts.isArrayLiteralExpression(node)) return [{ t: "arr", node }];
  if (WRAPPERS.some((test) => test(node))) return go(node.expression);
  return [unk(node, "an expression the check does not read")];
}

function identValues(node, sub) {
  const b = lookupName(node);
  if (!b) return [unk(node, `${node.text} is not a value of the web app`)];
  if (b.kind === "decl") return bindElement(declValues(b.node, sub), b.element, node, sub);
  if (b.kind === "import") return importValues(b, node, sub);
  if (b.kind === "param") return paramValues(b, node, sub);
  if (b.kind === "loop") return elementValues(b.stmt.expression, sub);
  if (b.kind === "callback") {
    return bindElement(elementValues(b.call.expression.expression, sub), b.element, node, sub);
  }
  return [unk(node, `${node.text} is not a value of the web app`)];
}

function declValues(decl, sub) {
  if (ts.isFunctionDeclaration(decl)) return [unk(decl, "a function, not a layer id")];
  if (!decl.initializer) return [unk(decl, "a declaration without a value")];
  return sub.go(decl.initializer);
}

function importValues(b, node, sub) {
  const decl = declOfBinding(b, sub.cx.index);
  return decl
    ? declValues(decl, sub)
    : [unk(node, `${node.text} is not exported by a web source file`)];
}

// A parameter: the value a helper call gives it (`env`), else what each caller passes at the same place.
function paramValues(b, node, sub) {
  if (sub.env?.has(b.param)) return bindElement(sub.env.get(b.param), b.element, node, sub);
  const at = b.fn.parameters.indexOf(b.param);
  const sites = callSitesOf(declOf(b.fn), sub.cx);
  if (sites.length === 0) return [unk(node, `no caller passes ${node.text}`)];
  const values = sites.flatMap((site) => argValuesAt(site, at, sub.cx));
  return bindElement(values, b.element, node, sub);
}

// The value a call site gives parameter `at`: a call its argument, a rendered component its props object.
function argValuesAt(site, at, cx) {
  if (!ts.isCallExpression(site)) return [{ t: "jsx", el: site }];
  const arg = site.arguments[at];
  return arg ? valuesOf(arg, cx, null, 0) : [unk(site, "the argument is missing")];
}

// A destructured binding `{ id }` (a parameter, a constant or a callback): the property of the value it is bound to.
function bindElement(values, element, node, sub) {
  if (!element) return values;
  return propValues(values, (element.propertyName ?? element.name).text, node, sub);
}

// The elements of a list: each element of a literal array, a loop or a `map` runs once with the element's values.
function elementValues(iterable, sub) {
  return sub
    .go(iterable)
    .flatMap((v) =>
      v.t === "arr"
        ? v.node.elements.flatMap((e) => sub.go(e))
        : [unk(v.node ?? iterable, "a loop over a value that is no list")],
    );
}

// The parameters of a helper, bound to the values of its arguments (in the caller's scope).
function argEnv(fn, call, sub) {
  const env = new Map();
  fn.parameters.forEach((p, i) => {
    if (!ts.isIdentifier(p.name)) return;
    const arg = call.arguments[i];
    env.set(p, arg ? sub.go(arg) : [unk(call, "the argument is missing")]);
  });
  return env;
}

// A call of a helper of the web app: its returned expressions, read with the arguments as the parameters' values.
function callValues(call, sub) {
  const callee = ts.isIdentifier(call.expression) ? lookupName(call.expression) : null;
  const decl = declOfBinding(callee, sub.cx.index);
  const fn = decl ? fnOf(decl) : null;
  if (!fn) return [unk(call, "a call that is not a helper of the web app")];
  const returns = returnExprs(fn);
  if (returns.length === 0) return [unk(call, "the helper returns no value")];
  const env = argEnv(fn, call, sub);
  return returns.flatMap((r) => valuesOf(r, sub.cx, env, sub.depth));
}
