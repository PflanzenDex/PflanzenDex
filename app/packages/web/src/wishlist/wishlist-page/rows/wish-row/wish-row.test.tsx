// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Candidate } from "@pflanzendex/core";
import { WishRow } from "./wish-row";
import { plain } from "@/shared/testing/plain-text";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const wish = {
  id: "w1",
  name: "Aloe vera",
  german: "Aloe",
  title: "Aloe (Aloe vera)",
  zone: { id: "z4", name: "Zone 4" },
  zoneText: "Zone 4 · 1 Pflanze",
  difficulty: 2,
  priority: { kind: "thinnest", text: "x" },
  image: null,
} as unknown as Candidate;

const noPhoto = { api: "http://api", token: async () => "tok" };

function Where() {
  const at = useLocation();
  return <output data-testid="where">{at.pathname + at.search}</output>;
}

function show(c: Candidate = wish) {
  return render(
    <MemoryRouter initialEntries={["/collection?view=wishlist"]}>
      <WishRow c={c} access={noPhoto} />
      <Where />
    </MemoryRouter>,
  );
}

describe("US-QS-32 · F-0161 a wish row is one object row that opens the wish's page", () => {
  it("US-QS-32 · F-0161 the row is one link with a 56 px thumbnail and no button beside it (no Gekauft, no Verwerfen)", () => {
    const { container } = show();
    expect(container.querySelector('[class~="size-[56px]"] svg')).not.toBeNull();
    expect(within(container).getAllByRole("link")).toHaveLength(1);
    expect(within(container).queryAllByRole("button")).toHaveLength(0);
    expect(container.textContent).not.toMatch(/Gekauft|Verwerfen/);
  });

  it("US-QS-32 · F-0163 choosing the row pushes the page of the wish, not a layer", async () => {
    show();
    const row = screen.getByRole("link", { name: /^Aloe/ });
    expect(row.getAttribute("aria-haspopup")).toBeNull();
    await userEvent.click(row);
    expect(screen.getByTestId("where").textContent).toBe("/collection/wish/w1");
  });

  it("US-QS-32 · F-0161 the title holds no rank number and the meta line no difficulty", () => {
    show();
    const row = screen.getByRole("link", { name: /^Aloe/ });
    expect(plain(row.textContent)).toBe("Aloe Aloe vera · Zone 4 · am meisten Platz");
    expect(row.textContent).not.toMatch(/^1\./);
    expect(row.textContent).not.toContain("Schwierigkeit");
  });

  it("US-QS-32 · F-0161 the row has a chevron", () => {
    const { container } = show();
    expect(container.querySelector("svg.lucide-chevron-right, [data-chevron]")).not.toBeNull();
  });
});

describe("US-QS-32 · F-0162 the meta line gives the reason of the rank (P-08, P-09)", () => {
  it("US-QS-32 a wish in the thinnest zone says it has the most room", () => {
    show({ ...wish, german: null, title: "Aloe vera" } as Candidate);
    expect(plain(screen.getByRole("link").textContent)).toBe("Aloe vera Zone 4 · am meisten Platz");
  });

  it("US-QS-32 a wish in a zone where all are equally full says so", () => {
    show({
      ...wish,
      german: null,
      title: "Aloe vera",
      priority: { kind: "tie", text: "x" },
    } as Candidate);
    expect(plain(screen.getByRole("link").textContent)).toBe(
      "Aloe vera Zone 4 · alle Zonen gleich belegt",
    );
  });

  it("US-QS-32 a wish in a fuller zone shows the zone with its stock, no invented reason", () => {
    show({
      ...wish,
      german: null,
      title: "Aloe vera",
      zoneText: "Zone 3 · 5 Pflanzen",
      zone: { id: "z3", name: "Zone 3" },
      priority: { kind: "other", text: "x" },
    } as Candidate);
    expect(plain(screen.getByRole("link").textContent)).toBe("Aloe vera Zone 3 · 5 Pflanzen");
  });

  it("US-QS-32 · P-08 a wish without a target zone says 'Ziel-Lichtzone unbekannt', not a zone", () => {
    show({
      ...wish,
      german: null,
      title: "Aloe vera",
      zone: null,
      zoneText: "Ziel-Zone unbekannt",
      priority: { kind: "zone_unknown", text: "x" },
    } as Candidate);
    expect(plain(screen.getByRole("link").textContent)).toBe("Aloe vera Ziel-Lichtzone unbekannt");
  });
});

describe("US-QS-32 · F-0161 the thumbnail: the stored picture, else the drawn placeholder", () => {
  it("US-QS-32 a wish without a stored picture asks for no picture and shows the drawn placeholder", () => {
    const fetchFn = vi.fn<typeof fetch>();
    vi.stubGlobal("fetch", fetchFn);
    const { container } = show({
      ...wish,
      image: {
        url: "https://upload.example/a.jpg",
        source: "Wikimedia Commons",
        license: null,
        stored: false,
      },
    } as unknown as Candidate);
    expect(fetchFn).not.toHaveBeenCalled();
    expect(container.querySelector('[class~="size-[56px]"] svg')).not.toBeNull();
    expect(container.querySelector("img")).toBeNull();
  });

  it("US-QS-32 a wish with a stored picture asks its thumbnail from /wishes/<id>/image and shows it", async () => {
    const requested: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async (url) => {
        requested.push(String(url));
        return {
          ok: true,
          status: 200,
          blob: async () => new Blob([new Uint8Array([1])]),
        } as Response;
      }),
    );
    URL.createObjectURL = vi.fn(() => "blob:wish");
    const { container } = show({
      ...wish,
      image: {
        url: "https://upload.example/a.jpg",
        source: "Wikimedia Commons",
        license: "CC0",
        stored: true,
      },
    } as unknown as Candidate);
    await waitFor(() =>
      expect(container.querySelector("img")?.getAttribute("src")).toBe("blob:wish"),
    );
    expect(requested).toEqual(["http://api/wishes/w1/image?size=thumb"]);
  });
});

describe("US-QS-32 the wish row names a species the SG-TYPE-08 way (F-0067, Q-76)", () => {
  it("US-QS-32 the row leads with the German name, upright; the scientific name is italic on the meta line", () => {
    const { container } = show();
    const title = within(container).getByText("Aloe");
    expect(title.querySelector("i")).toBeNull();
    const latin = within(container).getByText("Aloe vera");
    expect(latin.tagName).toBe("I");
  });

  it("US-QS-32 a wish without a German name shows its scientific name once, italic", () => {
    const { container } = show({ ...wish, german: null, title: "Aloe vera" } as Candidate);
    expect(within(container).getAllByText("Aloe vera")).toHaveLength(1);
    expect(within(container).getByText("Aloe vera").tagName).toBe("I");
  });

  it("US-QS-32 the German name hyphenates at syllables and the scientific name never does (issue 2366)", () => {
    const { container } = show();
    expect(within(container).getByText("Aloe").className.split(" ")).toContain("hyphens-auto");
    expect(within(container).getByText("Aloe vera").className.split(" ")).toContain(
      "hyphens-manual",
    );
  });

  it("US-QS-32 a German name equal to the scientific name is not a second name (F-0067)", () => {
    const { container } = show({
      ...wish,
      name: "Monstera adansonii",
      german: "Monstera adansonii",
      title: "Monstera adansonii",
    } as Candidate);
    expect(within(container).getAllByText("Monstera adansonii")).toHaveLength(1);
  });

  it("US-QS-32 the row's name is its visible text (WCAG 2.5.3): no aria-label", () => {
    show();
    expect(screen.getByRole("link", { name: /^Aloe/ }).hasAttribute("aria-label")).toBe(false);
  });
});
