// UI texts live in message tables (FR-QG-26, ADR 0004): JSX text, user-facing props and announcer
// messages in app/packages/web/src may not be string literals, and a plain .ts module holds no German text and no
// sentence in a user-facing property (issue 3038). A text with no letter (punctuation, numbers,
// symbols such as "·" or "–") is not a UI text. The rule takes no option: no file has an allowance (issue 2944).

const LETTER = /\p{L}/u;

// Props whose value a user reads or hears. Props named …Label or …Text count as well.
export const USER_FACING_PROPS = new Set([
  "aria-label",
  "aria-description",
  "aria-roledescription",
  "aria-valuetext",
  "title",
  "placeholder",
  "alt",
  "label",
  "description",
  "hint",
  "help",
  "caption",
  "heading",
  "message",
  "text",
]);
const USER_FACING_SUFFIX = /[a-z](Label|Text)$/;

// Calls whose message argument is announced: announce("…"), also as a method (announcer.announce("…")).
const MESSAGE_KEYS = new Set(["message", "label"]);

export const isUserFacingProp = (name) =>
  USER_FACING_PROPS.has(name) || USER_FACING_SUFFIX.test(name);

const hasLetter = (text) => LETTER.test(text);

// The string literals an expression can evaluate to: plain strings, templates and the branches of `a ? b : c`
// and `a ?? b` / `a || b`. Other expressions (variables, calls, table lookups) are not literals.
function literalNodes(node) {
  if (!node) return [];
  if (node.type === "Literal" && typeof node.value === "string")
    return hasLetter(node.value) ? [node] : [];
  if (node.type === "TemplateLiteral")
    return node.quasis.some((q) => hasLetter(q.value.cooked ?? "")) ? [node] : [];
  if (node.type === "ConditionalExpression")
    return [...literalNodes(node.consequent), ...literalNodes(node.alternate)];
  if (node.type === "LogicalExpression")
    return [...literalNodes(node.left), ...literalNodes(node.right)];
  if (node.type === "JSXExpressionContainer") return literalNodes(node.expression);
  return [];
}

function messageLiterals(objectNode) {
  if (objectNode?.type !== "ObjectExpression") return [];
  return objectNode.properties.flatMap((p) => {
    if (p.type !== "Property" || p.key.type !== "Identifier") return [];
    if (p.value.type === "ObjectExpression") return messageLiterals(p.value);
    return MESSAGE_KEYS.has(p.key.name) ? literalNodes(p.value) : [];
  });
}

function isMessageCall(callee) {
  if (callee.type === "Identifier") return callee.name === "announce";
  if (callee.type !== "MemberExpression" || callee.property.type !== "Identifier") return false;
  const { name } = callee.property;
  return name === "announce";
}

// Plain .ts modules hold texts outside JSX: text maps, schema messages, label functions (issue 3038). Two signs show one:
// a German letter or a common German word anywhere, or two words in a row as the value of a user-facing property.
const GERMAN = /[äöüÄÖÜß]|\b(du|bist|bitte|nicht|kein|keine|wird|sobald|deine|dein)\b/i;
const SENTENCE = /\p{L}{2,}\s+\p{L}{2,}/u;

function textOf(node) {
  if (node.type === "TemplateLiteral")
    return node.quasis.map((q) => q.value.cooked ?? "").join(" ");
  return typeof node.value === "string" ? node.value : "";
}

function moduleVisitors(found) {
  const german = (node) => {
    if (GERMAN.test(textOf(node))) found.add(node);
  };
  return {
    Literal: german,
    TemplateLiteral: german,
    Property(node) {
      if (node.computed || node.key.type !== "Identifier" || !isUserFacingProp(node.key.name))
        return;
      for (const literal of literalNodes(node.value))
        if (SENTENCE.test(textOf(literal))) found.add(literal);
    },
  };
}

const noLiteralText = {
  meta: {
    type: "problem",
    docs: {
      description: "UI texts come from a message table (*.de.json), not from string literals",
    },
    schema: [],
    messages: {
      literal:
        "UI text as a literal: move it into the feature's *.de.json and read it through texts() (FR-QG-26).",
    },
  },
  create(context) {
    const found = new Set();
    const add = (nodes) => nodes.forEach((node) => found.add(node));
    return {
      ...(context.filename.endsWith(".ts") ? moduleVisitors(found) : {}),
      JSXText(node) {
        if (hasLetter(node.value)) found.add(node);
      },
      JSXExpressionContainer(node) {
        if (node.parent.type === "JSXElement" || node.parent.type === "JSXFragment")
          add(literalNodes(node.expression));
      },
      JSXAttribute(node) {
        if (node.name.type === "JSXIdentifier" && isUserFacingProp(node.name.name))
          add(literalNodes(node.value));
      },
      CallExpression(node) {
        if (!isMessageCall(node.callee)) return;
        const [first] = node.arguments;
        add(first?.type === "ObjectExpression" ? messageLiterals(first) : literalNodes(first));
      },
      "Program:exit"() {
        for (const node of found) context.report({ node, messageId: "literal" });
      },
    };
  },
};

export default { rules: { "no-literal-text": noLiteralText } };
