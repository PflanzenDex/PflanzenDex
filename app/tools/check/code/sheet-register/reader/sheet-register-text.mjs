// The values of the layer-id expressions (FX-41, issue 2748): a text (`str`), a family prefix (`pre`: a text that the address
// completes at run time, as `plant-${id}` does), or unknown (`unk`, with the node and the reason). Object and array literals
// are `obj` and `arr`, the props of a rendered component are `jsx`. `concat` joins the parts of a template or a `+`.
const MAX_COMBOS = 16;

export const str = (v) => ({ t: "str", v });
export const pre = (v) => ({ t: "pre", v });
export const unk = (node, why) => ({ t: "unk", node, why });

// Joins the parts of a template or a `+` into text. Each part is a list of alternatives; the result lists the alternatives
// of the whole. The text stops at the first part that is not a text, so the rest of it is a family prefix.
export function concat(node, parts) {
  let combos = [{ acc: "", open: false, at: node }];
  for (const alts of parts) {
    const next = [];
    for (const c of combos) {
      if (c.open) next.push(c);
      else for (const v of alts) next.push(joinPart(c, v));
    }
    combos = next.slice(0, MAX_COMBOS);
  }
  return combos.map((c) => {
    if (!c.open) return str(c.acc);
    return c.acc ? pre(c.acc) : unk(c.at, "a name built from values the check does not read");
  });
}

function joinPart(c, v) {
  if (v.t === "str") return { ...c, acc: c.acc + v.v };
  if (v.t === "pre") return { acc: c.acc + v.v, open: true, at: c.at };
  return { acc: c.acc, open: true, at: v.node ?? c.at };
}
