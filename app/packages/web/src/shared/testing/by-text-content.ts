// Test helper: a text that markup splits into several elements, such as a species name set in italics inside a sentence.
// It matches the innermost element whose whole text is `text`; `findByText` alone reads the text nodes of one element only.
export function byTextContent(text: string | RegExp) {
  const is = (el: Element) =>
    typeof text === "string" ? el.textContent === text : text.test(el.textContent ?? "");
  return (_: string, el: Element | null): boolean =>
    el !== null && is(el) && !Array.from(el.children).some(is);
}
