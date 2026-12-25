// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SpeciesPicture } from "./species-picture";

const token = async () => "tok";
const stored = {
  imageUrl: "https://upload.wikimedia.org/a.jpg",
  imageSourceUrl: "https://de.wikipedia.org/wiki/Aloe_vera",
  imageCredit: {
    fileUrl: "https://commons.wikimedia.org/wiki/File:A.jpg",
    license: "CC-BY-SA-4.0",
    author: "Ada Beispiel",
  },
};

/** The picture read answers `body` with `status`; the address of every call is kept. */
const stub = (body: unknown, status = 200) => {
  const fetchStub = vi.fn<typeof fetch>(async () => new Response(JSON.stringify(body), { status }));
  vi.stubGlobal("fetch", fetchStub);
  return fetchStub;
};
const view = () =>
  render(
    <SpeciesPicture
      api="http://api"
      token={token}
      speciesId="id 1"
      species="Aloe vera"
      family="Asphodelaceae"
    />,
  );

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("US-POK-03 the catalog picture of a species in its profile", () => {
  it("US-POK-03 shows the stored picture with a link that names author and license (SG-PHOTO-03)", async () => {
    const fetchStub = stub({ picture: stored });
    view();
    const img = await screen.findByRole("img", { name: "Bild von Aloe vera" });
    expect(img.getAttribute("src")).toBe(stored.imageUrl);
    const credit = screen.getByRole("link", { name: /Ada Beispiel/ });
    expect(credit.getAttribute("href")).toBe(stored.imageCredit.fileUrl);
    expect(credit.textContent).toContain("Wikimedia Commons");
    expect(String(fetchStub.mock.calls[0]?.[0])).toBe("http://api/pokedex/species/id%201/picture");
  });

  it("US-POK-03 a stored picture of a species without an article keeps the credit with the Commons file page", async () => {
    stub({ picture: { ...stored, imageSourceUrl: null } });
    view();
    const credit = await screen.findByRole("link", { name: /Ada Beispiel/ });
    expect(credit.getAttribute("href")).toBe(stored.imageCredit.fileUrl);
    expect(screen.queryByText(/Link unbekannt/)).toBeNull();
  });

  it("US-POK-03 · US-QS-14 a species without a picture keeps the 4:3 box with the drawn placeholder of its family and no credit line (SG-PHOTO-02)", async () => {
    stub({ picture: null });
    const { container } = view();
    await waitFor(() => expect(container.querySelector("[data-motif]")).not.toBeNull());
    const box = container.querySelector("[data-motif]")?.parentElement;
    expect(box?.className).toContain("aspect-[4/3]");
    expect(container.querySelector("figcaption")).toBeNull();
    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("US-POK-03 a picture that cannot be read shows the drawn family placeholder, not 'no picture' (P-10)", async () => {
    stub({ error: { code: "internal.error" } }, 500);
    const { container } = view();
    await waitFor(() => expect(container.querySelector("[data-motif]")).not.toBeNull());
    expect(screen.queryByRole("img")).toBeNull();
  });
});
