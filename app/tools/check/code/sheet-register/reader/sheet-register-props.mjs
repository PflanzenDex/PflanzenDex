// The properties of the values of the layer-id reader (FX-41, issue 2748): a property of an object literal, an attribute of a
// rendered component (its props, the last one written or the last spread that has it), and an index into an object literal.
// The expressions are read through `sub.go` (the reader of the caller), so this module imports no reader.
import ts from "typescript";
import { str, unk } from "./sheet-register-text.mjs";

// The property `name` of each value: of an object literal (none when it lacks it: a union member that TypeScript has
// narrowed away), of a rendered component's props, else unknown. Nothing found at all is unknown.
export function propValues(values, name, node, sub) {
  const found = values.flatMap((v) => {
    if (v.t === "obj") return objProp(v.node, name, sub);
    if (v.t === "jsx") return attrValues(v.el, name, sub);
    return [
      v.t === "unk" ? v : unk(v.node ?? node, `${name} is read from a value without properties`),
    ];
  });
  return found.length > 0 ? found : [unk(node, `${name} is not a property of the value`)];
}

// The values of one entry of an object literal: `key: value` or `key` (shorthand); a spread is unknown.
export function entryValues(p, sub) {
  if (ts.isPropertyAssignment(p)) return sub.go(p.initializer);
  if (ts.isShorthandPropertyAssignment(p)) return sub.go(p.name);
  return [unk(p, "a spread in an object of layer values")];
}

function objProp(objNode, name, sub) {
  for (const p of objNode.properties) {
    if (p.name?.text !== name) continue;
    if (ts.isPropertyAssignment(p) || ts.isShorthandPropertyAssignment(p))
      return entryValues(p, sub);
  }
  return [];
}

// The attribute `name` of a rendered component: the last one written, else the last spread that has it.
export function attrValues(el, name, sub) {
  const props = el.attributes.properties;
  const attr = [...props].reverse().find((p) => ts.isJsxAttribute(p) && p.name.text === name);
  if (attr) return attrOf(attr, sub);
  for (const s of [...props].reverse().filter(ts.isJsxSpreadAttribute)) {
    const values = propValues(sub.go(s.expression), name, el, sub);
    if (values.some((v) => v.t !== "unk")) return values;
  }
  return [unk(el, `${name} is not passed to this element`)];
}

function attrOf(attr, sub) {
  const init = attr.initializer;
  if (init === undefined) return [unk(attr, "a flag without a value")];
  if (ts.isStringLiteral(init)) return [str(init.text)];
  return sub.go(init);
}

// `value[key]`: the entry of a literal key, else every entry of the object (the key is one of them at run time).
export function indexValues(node, sub) {
  const objects = sub.go(node.expression);
  const key = node.argumentExpression;
  if (ts.isStringLiteral(key)) return propValues(objects, key.text, node, sub);
  return objects.flatMap((v) =>
    v.t === "obj"
      ? v.node.properties.flatMap((p) => entryValues(p, sub))
      : [unk(node, "an index into a value that is no object")],
  );
}
