// Source index of the sheet register (FX-41, US-QS-32, issue 2748): the TypeScript files of the web app, parsed once with
// their top-level declarations and imports. The check reads only the syntax tree (no type checker), so a run takes seconds.
// Paths are relative to app/ (`packages/web/src/...`), the form the register and the baseline use too.
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

export const WEB_SRC = "packages/web/src";
const ALIAS = "@/";
// Tests, stories, type declarations and the story harness are no product code: their layer addresses are not checked.
const EXCLUDED = /\.(test|stories)\.tsx?$|\.d\.ts$|\/stories\//;

/** Whether a relative path is a product source file of the web app (not a test, a story or a declaration). */
export const isProductSource = (rel) => /\.tsx?$/.test(rel) && !EXCLUDED.test(rel);

/** The relative paths of the product source files of the web app, sorted. */
export function sourcePaths(appRoot) {
  const found = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.tsx?$/.test(entry.name))
        found.push(path.relative(appRoot, full).split(path.sep).join("/"));
    }
  };
  walk(path.join(appRoot, WEB_SRC));
  return found.filter(isProductSource).sort();
}

/** The texts of the product source files, keyed by relative path (the input of `buildIndex`). */
export function readTexts(appRoot) {
  return new Map(
    sourcePaths(appRoot).map((rel) => [rel, fs.readFileSync(path.join(appRoot, rel), "utf8")]),
  );
}

// The top-level variable or function declaration `name` of a file, or null.
function topDecl(sf, name) {
  for (const st of sf.statements) {
    if (ts.isVariableStatement(st)) {
      const found = st.declarationList.declarations.find(
        (d) => ts.isIdentifier(d.name) && d.name.text === name,
      );
      if (found) return found;
    }
    if (ts.isFunctionDeclaration(st) && st.name?.text === name) return st;
  }
  return null;
}

/** Index of the texts: `files` (relative path to SourceFile), import resolution and exported declarations. */
export function buildIndex(texts) {
  const files = new Map();
  for (const [rel, text] of texts) {
    const kind = rel.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
    files.set(rel, ts.createSourceFile(rel, text, ts.ScriptTarget.Latest, true, kind));
  }
  const index = {
    files,
    resolveModule(fromRel, spec) {
      let base = null;
      if (spec.startsWith(ALIAS)) base = `${WEB_SRC}/${spec.slice(ALIAS.length)}`;
      else if (spec.startsWith(".")) base = path.posix.join(path.posix.dirname(fromRel), spec);
      if (base === null) return null;
      const candidates = [
        `${base}.ts`,
        `${base}.tsx`,
        `${base}/index.ts`,
        `${base}/index.tsx`,
        base,
      ];
      return candidates.find((c) => files.has(c)) ?? null;
    },
    /** The declaration `name` that a file exports (directly, by an export list or by a re-export), or null. */
    exportedDecl(rel, name, depth = 0) {
      const sf = files.get(rel);
      if (!sf || depth > 4) return null;
      const local = topDecl(sf, name);
      if (local) return { rel, node: local };
      for (const st of sf.statements) {
        if (!ts.isExportDeclaration(st) || !st.exportClause || !ts.isNamedExports(st.exportClause))
          continue;
        const el = st.exportClause.elements.find((e) => e.name.text === name);
        if (!el) continue;
        const original = (el.propertyName ?? el.name).text;
        if (!st.moduleSpecifier)
          return topDecl(sf, original) ? { rel, node: topDecl(sf, original) } : null;
        const target = index.resolveModule(rel, st.moduleSpecifier.text);
        return target ? index.exportedDecl(target, original, depth + 1) : null;
      }
      return null;
    },
  };
  return index;
}

/** The import that binds `localName` in a file: the module specifier and the exported name, or null. */
export function importOf(sf, localName) {
  for (const st of sf.statements) {
    if (!ts.isImportDeclaration(st) || !st.importClause) continue;
    const { name, namedBindings } = st.importClause;
    if (name?.text === localName) return { spec: st.moduleSpecifier.text, name: "default" };
    if (!namedBindings || !ts.isNamedImports(namedBindings)) continue;
    const el = namedBindings.elements.find((e) => e.name.text === localName);
    if (el) return { spec: st.moduleSpecifier.text, name: (el.propertyName ?? el.name).text };
  }
  return null;
}
