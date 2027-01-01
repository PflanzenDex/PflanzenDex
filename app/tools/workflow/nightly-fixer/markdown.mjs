// US-QG-02 (issue 2670): makes agent text safe inside an issue or pull request body: no notification, no closing
// keyword, and no markdown that escapes its fence.

export const ZWSP = "\u200b";

/** Breaks mentions (@name) and issue references (#12) with a zero-width space, so they neither notify nor close. */
export function neutralise(text) {
  return String(text ?? "")
    .replace(/@(?=[A-Za-z0-9])/g, `@${ZWSP}`)
    .replace(/#(?=\d)/g, `#${ZWSP}`);
}

/** Wraps text in a code fence longer than any run of backticks inside it. */
export function fence(text) {
  const body = String(text ?? "");
  const longest = Math.max(0, ...(body.match(/`+/g) ?? []).map((run) => run.length));
  const marks = "`".repeat(Math.max(3, longest + 1));
  return `${marks}\n${body}\n${marks}`;
}
