// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { SourceLinkContext, type OutsideSourceLink } from "./source-link-context";
import { SourceLinks } from "./source-links";

afterEach(cleanup);

const SOURCE = {
  about: "Grüne Triebe",
  name: "Royal Horticultural Society (englisch)",
  url: "https://www.rhs.org.uk/problems/reversion",
  retrievedAt: "2026-12-31",
};

const Link: OutsideSourceLink = ({ href, name, className }) => (
  <a href={href} className={className}>
    {name}
  </a>
);

describe("US-VAR-08 the sources under a statement (SG-PHOTO-04, P-08)", () => {
  it("US-VAR-08 names what the source backs, links to the page with a 44 px target and says when it was read", () => {
    render(
      <SourceLinkContext.Provider value={Link}>
        <SourceLinks sources={[SOURCE]} />
      </SourceLinkContext.Provider>,
    );
    const link = screen.getByRole("link", { name: SOURCE.name });
    expect(link.getAttribute("href")).toBe(SOURCE.url);
    expect(link.className).toContain("min-h-11");
    const item = screen.getByRole("listitem");
    expect(item.textContent).toContain("Grüne Triebe, abgerufen am 31.12.2026");
  });

  it("US-VAR-08 names the source as text where no link is handed over", () => {
    render(<SourceLinks sources={[SOURCE]} />);
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.getByRole("listitem").textContent).toContain(SOURCE.name);
  });

  it("US-VAR-08 shows nothing without a source", () => {
    const { container } = render(<SourceLinks sources={[]} />);
    expect(container.childElementCount).toBe(0);
  });
});
