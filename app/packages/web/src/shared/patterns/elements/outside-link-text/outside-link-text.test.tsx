// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { OutsideLinkText } from "./outside-link-text";

afterEach(cleanup);

const link = (text: string) => {
  render(
    <a href="https://example.org/seite">
      <OutsideLinkText text={text} />
    </a>,
  );
  return screen.getByRole("link", { name: text });
};

describe("US-QS-32 · SG-PHOTO-04 the text of a link to an outside page", () => {
  it("US-QS-32 carries the external-link icon, hidden from assistive technology, and keeps its name", () => {
    const anchor = link("Bild: Wikipedia (CC BY-SA)");
    expect(anchor.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
    expect(anchor.textContent).toBe("Bild: Wikipedia (CC BY-SA)");
  });

  it("US-QS-32 keeps the icon after the last word in one text run, so it never stands alone on a line", () => {
    const anchor = link("Bild: Wikipedia (CC BY-SA)");
    expect(anchor.children).toHaveLength(1);
    const last = anchor.querySelector("svg")?.parentElement as HTMLElement;
    expect(last.textContent).toBe("BY-SA)");
    expect(last.className).toContain("whitespace-nowrap");
    expect(last.lastElementChild?.tagName.toLowerCase()).toBe("svg");
  });

  it("US-QS-32 a long last word wraps inside itself, only its end stays with the icon", () => {
    const host = "bilder.ein-sehr-langer-name-einer-gaertnerei.example.org";
    const anchor = link(host);
    expect(anchor.textContent).toBe(host);
    const end = anchor.querySelector("svg")?.parentElement as HTMLElement;
    expect(end.textContent).toBe(".org");
    expect(end.className).toContain("whitespace-nowrap");
  });

  it("US-QS-32 a single word carries the icon too", () => {
    const anchor = link("GBIF");
    expect((anchor.querySelector("svg")?.parentElement as HTMLElement).textContent).toBe("GBIF");
  });
});
