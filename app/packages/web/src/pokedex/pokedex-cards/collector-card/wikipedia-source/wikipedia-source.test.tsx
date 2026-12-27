// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { WikipediaSource } from "./wikipedia-source";

const ARTICLE = "https://de.wikipedia.org/wiki/Echte_Aloe";

afterEach(cleanup);

describe("FR-POK-07 · US-QS-06 the credit of Wikipedia content", () => {
  it("FR-POK-07 names source and license and links the article in a new tab", () => {
    render(<WikipediaSource label="Quelle" sourceUrl={ARTICLE} shown />);
    const link = screen.getByRole("link", { name: "Quelle: Wikipedia (CC BY-SA)" });
    expect(link.getAttribute("href")).toBe(ARTICLE);
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
  });

  it("FR-POK-07 · P-08 without an address the source and license stand as text while the content shows", () => {
    render(<WikipediaSource label="Bild" sourceUrl={null} shown />);
    expect(screen.getByText("Bild: Wikipedia (CC BY-SA), Link unbekannt")).toBeTruthy();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("FR-POK-07 without content and address nothing stands there", () => {
    const { container } = render(<WikipediaSource label="Bild" sourceUrl={null} shown={false} />);
    expect(container.textContent).toBe("");
  });
});
