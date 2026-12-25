// US-QS-30: the stored answers of a build are read by the builds after it, so each family of stored answers has a number for
// the shape of its data (families.ts). `answer-shapes.json` holds one print of the types for each stored query. When a type
// changes, the print differs: raise the number of the family, then record the number and the new print there.
// @vitest-environment node
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { beforeAll, describe, expect, it } from "vitest";
import recorded from "./answer-shapes.json";
import { ACCOUNT_SHAPE, STORED, familyOf } from "./families";

type Query = { key: string[]; data: string };

const web = path.resolve(fileURLToPath(import.meta.url), "../../../../..");
const source = path.join(web, "src") + path.sep;
const where = (node: ts.Node) => path.relative(source, node.getSourceFile().fileName);

function program(): ts.Program {
  const config = ts.readConfigFile(path.join(web, "tsconfig.json"), (f) => ts.sys.readFile(f));
  const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, web);
  const files = parsed.fileNames.filter((f) => !/\.(test|stories)\.tsx?$/.test(f));
  return ts.createProgram(files, parsed.options);
}

let checker: ts.TypeChecker;
const queries: Query[] = [];
/** Files that pass a query on with a type they do not know: their callers hold the key and the type. */
const wrappers = new Set<string>();
const unread: string[] = [];
let account = "";

const PRIMITIVE =
  ts.TypeFlags.StringLike |
  ts.TypeFlags.NumberLike |
  ts.TypeFlags.BooleanLike |
  ts.TypeFlags.Null |
  ts.TypeFlags.Undefined |
  ts.TypeFlags.Unknown |
  ts.TypeFlags.Any |
  ts.TypeFlags.Never;

const argumentsOf = (type: ts.Type, seen: readonly ts.Type[]) =>
  checker.getTypeArguments(type as ts.TypeReference).map((t) => print(t, seen));

/** An optional function is something a view adds (`ApiError.dismiss`); no answer arrives with it. */
const added = (p: ts.Symbol) =>
  p.flags & ts.SymbolFlags.Optional &&
  checker.getTypeOfSymbol(p).getNonNullableType().getCallSignatures().length > 0;

function printFields(type: ts.Type, seen: readonly ts.Type[]): string {
  const held = checker.getPropertiesOfType(type).filter((p) => !added(p));
  const fields = held.map((p) => {
    const optional = p.flags & ts.SymbolFlags.Optional ? "?" : "";
    return `${p.name}${optional}:${print(checker.getTypeOfSymbol(p), seen)}`;
  });
  const indexed = checker
    .getIndexInfosOfType(type)
    .map((i) => `[${print(i.keyType, seen)}]:${print(i.type, seen)}`);
  return `{${[...fields, ...indexed].sort().join(";")}}`;
}

function printObject(type: ts.Type, seen: readonly ts.Type[]): string {
  if (checker.isTupleType(type)) return `[${argumentsOf(type, seen).join(",")}]`;
  if (checker.isArrayType(type)) return `(${argumentsOf(type, seen).join()})[]`;
  if (type.getCallSignatures().length > 0) return "function";
  const name = type.symbol?.getName() ?? "";
  if (["Date", "Blob", "File"].includes(name)) return name;
  if (/^(Readonly)?(Map|Set)$/.test(name)) return `${name}<${argumentsOf(type, seen).join()}>`;
  const depth = seen.indexOf(type);
  return depth >= 0 ? `^${depth}` : printFields(type, [...seen, type]);
}

/** The text of a type as far as it matters for data that is stored: names are followed down to what they hold. */
function print(type: ts.Type, seen: readonly ts.Type[] = []): string {
  if (type.isStringLiteral() || type.isNumberLiteral()) return JSON.stringify(type.value);
  if (type.isUnion()) return [...new Set(type.types.map((t) => print(t, seen)))].sort().join("|");
  if (type.flags & PRIMITIVE) return checker.typeToString(type);
  // A branded string is a string.
  const base = type.isIntersection() ? type.types.find((t) => t.flags & PRIMITIVE) : undefined;
  return base ? print(base, seen) : printObject(type, seen);
}

const unwrap = (e: ts.Expression): ts.Expression =>
  ts.isAsExpression(e) ||
  ts.isParenthesizedExpression(e) ||
  ts.isSatisfiesExpression(e) ||
  ts.isNonNullExpression(e)
    ? unwrap(e.expression)
    : e;

function declarationOf(name: ts.Node): ts.Declaration | undefined {
  let symbol =
    ts.isIdentifier(name) && ts.isShorthandPropertyAssignment(name.parent)
      ? checker.getShorthandAssignmentValueSymbol(name.parent)
      : checker.getSymbolAtLocation(name);
  if (symbol && symbol.flags & ts.SymbolFlags.Alias) symbol = checker.getAliasedSymbol(symbol);
  return symbol?.valueDeclaration;
}

/** What a function answers when its body is one expression or ends in one `return`. */
function answerOf(node: ts.Node | undefined): ts.Expression | undefined {
  if (!node) return undefined;
  if (ts.isVariableDeclaration(node)) return answerOf(node.initializer);
  if (ts.isArrowFunction(node) || ts.isFunctionDeclaration(node)) {
    const body = node.body;
    if (!body) return undefined;
    if (!ts.isBlock(body)) return body;
    return body.statements.find(ts.isReturnStatement)?.expression;
  }
  return undefined;
}

/** The fixed parts at the start of a query key, or `undefined` where the code does not show them. */
function fixedParts(expression: ts.Expression): { parts: string[]; open: boolean } | undefined {
  const e = unwrap(expression);
  if (ts.isArrayLiteralExpression(e)) {
    const parts: string[] = [];
    for (const element of e.elements) {
      if (ts.isStringLiteral(element)) parts.push(element.text);
      else if (ts.isSpreadElement(element)) {
        const spread = fixedParts(element.expression);
        if (!spread) return undefined;
        parts.push(...spread.parts);
        if (spread.open) return { parts, open: true };
      } else return { parts, open: true };
    }
    return { parts, open: false };
  }
  if (ts.isCallExpression(e)) {
    const hook = e.expression.getText() === "useMemo" ? e.arguments[0] : undefined;
    const answer = answerOf(hook ?? declarationOf(e.expression));
    return answer && fixedParts(answer);
  }
  const declared = declarationOf(ts.isPropertyAccessExpression(e) ? e.name : e);
  return declared && ts.isVariableDeclaration(declared) && declared.initializer
    ? fixedParts(declared.initializer)
    : undefined;
}

/** The data a `load` or `queryFn` of this type resolves with: the value of its ok answer. */
function dataOf(load: ts.Type, answers: "response" | "data"): ts.Type | undefined {
  const [signature] = load.getNonNullableType().getCallSignatures();
  if (!signature) return undefined;
  const returned = checker.getReturnTypeOfSignature(signature);
  const resolved = checker.getAwaitedType(returned) ?? returned;
  if (answers === "data") return resolved;
  const parts = resolved.isUnion() ? resolved.types : [resolved];
  const ok = parts.find((p) => p.getProperty("value"));
  const value = ok?.getProperty("value");
  return value && checker.getTypeOfSymbol(value);
}

function add(key: ts.Expression, load: ts.Expression, answers: "response" | "data") {
  const data = dataOf(checker.getTypeAtLocation(load), answers);
  if (!data) return unread.push(`${where(load)}: no data type for ${load.getText()}`);
  // `T`, or `Awaited<T>` of a generic function: the types are known only to the callers.
  if (data.flags & (ts.TypeFlags.TypeParameter | ts.TypeFlags.Conditional))
    return wrappers.add(where(load));
  const fixed = fixedParts(key);
  if (!fixed?.parts.length) return unread.push(`${where(key)}: no key in ${key.getText()}`);
  queries.push({ key: fixed.parts, data: print(data) });
}

/** The value a name in an object or an element stands for. */
function valueOf(member: ts.ObjectLiteralElementLike | ts.JsxAttributeLike) {
  if (ts.isPropertyAssignment(member)) return member.initializer;
  if (ts.isShorthandPropertyAssignment(member)) return member.name;
  if (ts.isJsxAttribute(member) && member.initializer && ts.isJsxExpression(member.initializer))
    return member.initializer.expression;
  return undefined;
}

/** An object or an element that names a key and what loads it. */
function visitMembers(members: ts.NodeArray<ts.ObjectLiteralElementLike | ts.JsxAttributeLike>) {
  const named = (name: string) => {
    const member = members.find((m) => m.name?.getText() === name);
    return member && valueOf(member);
  };
  const key = named("queryKey");
  const load = named("load");
  const queryFn = named("queryFn");
  if (key && load) add(key, load, "response");
  else if (key && queryFn) add(key, queryFn, "data");
}

/** A call of a request hook names both where this test reads them; `loadShared` takes them as arguments. */
function visitCall(node: ts.CallExpression) {
  const callee = node.expression.getText();
  const [first, key, , load] = node.arguments;
  if (callee === "loadShared" && key && load) add(key, load, "response");
  if (!/^useRequest(Pages)?$/.test(callee)) return;
  const members = first && ts.isObjectLiteralExpression(first) ? first.properties : [];
  if (members.filter((m) => /^(queryKey|load)$/.test(m.name?.getText() ?? "")).length < 2)
    unread.push(`${where(node)}: name \`queryKey\` and \`load\` in the call`);
}

function visit(node: ts.Node): void {
  if (ts.isObjectLiteralExpression(node)) visitMembers(node.properties);
  else if (ts.isJsxAttributes(node)) visitMembers(node.properties);
  else if (ts.isCallExpression(node)) visitCall(node);
  ts.forEachChild(node, visit);
}

function readAccount(file: ts.SourceFile): void {
  ts.forEachChild(file, (node) => {
    if (ts.isTypeAliasDeclaration(node) && node.name.text === "Account")
      account = print(checker.getTypeAtLocation(node.name));
  });
}

const short = (texts: Iterable<string>) =>
  createHash("sha256")
    .update([...new Set(texts)].sort().join("\n"))
    .digest("hex")
    .slice(0, 12);

/** The print of each stored query, by its family. */
function printed() {
  const families: Record<string, Record<string, string[]>> = {};
  for (const q of queries) {
    const family = familyOf(q.key);
    if (!family) continue;
    ((families[family] ??= {})[q.key.join("/")] ??= []).push(q.data);
  }
  families["account"] = { account: [account] };
  return Object.fromEntries(
    Object.entries(families).map(([family, keys]) => [
      family,
      {
        shape: family === "account" ? ACCOUNT_SHAPE : STORED[family],
        queries: Object.fromEntries(
          Object.entries(keys)
            .sort()
            .map(([key, data]) => [key, short(data)]),
        ),
      },
    ]),
  );
}

beforeAll(() => {
  const built = program();
  checker = built.getTypeChecker();
  for (const file of built.getSourceFiles()) {
    if (file.isDeclarationFile || !path.normalize(file.fileName).startsWith(source)) continue;
    if (file.fileName.endsWith("/account/api/account-api.ts")) readAccount(file);
    visit(file);
  }
}, 120_000);

describe("US-QS-30 the shape of a stored answer", () => {
  it("US-QS-30 the key and the data of every query of the app can be read", () => {
    expect(unread).toEqual([]);
    expect([...wrappers].sort()).toEqual(recorded.wrappers);
    expect(account).toContain("features");
  });

  it("US-QS-30 what is stored is plain data, which the device can keep", () => {
    const stored = queries.filter((q) => familyOf(q.key));
    const unkept = stored.filter((q) => /function|\bBlob\b|\bFile\b/.test(q.data));
    expect(unkept.map((q) => q.key.join("/"))).toEqual([]);
  });

  it("US-QS-30 a changed type of a stored answer needs a higher number of its family", () => {
    // Where this differs: raise the number in families.ts if a type changed, then record the number and the print here.
    expect(printed()).toEqual(recorded.families);
  });

  it("US-QS-30 every query is either stored or named as not stored", () => {
    const other = queries.filter((q) => !familyOf(q.key)).map((q) => q.key.join("/"));
    expect([...new Set(other)].sort()).toEqual(recorded.notStored);
  });
});
