// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { BoughtList as Bought, DiscardedList as Discarded } from "@pflanzendex/core";
import { BoughtList } from "./bought-list/bought-list";
import { DiscardedList } from "./discarded-list/discarded-list";
import { expectWholeParts } from "@/shared/testing/meta-parts";
import { plain } from "@/shared/testing/plain-text";

// US-QS-32 (SG-LIST-03, #1945): "Gekauft" and "Verworfen" are object rows: the thumbnail of the wish, its name, one meta line and
// one trailing element. No text with an arrow glyph stands in a row; a purchase that became a plant opens the plant.
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const access = { api: "http://api", token: async () => "tok" };
const HINT = { text: "Hinweis.", nextAction: "Weiter." };
const STORED = {
  url: "https://upload.example/a.jpg",
  source: "Wikimedia Commons",
  license: "CC0",
  stored: true,
};

const bought = (rows: Partial<Bought["bought"][number]>[]): Bought => ({
  bought: rows.map((r, i) => ({
    id: `b${i + 1}`,
    name: "Aloe vera",
    title: "Aloe (Aloe vera)",
    german: "Aloe",
    image: null,
    specimenId: null,
    ...r,
  })),
  hint: HINT,
});
const discarded = (rows: Partial<Discarded["discarded"][number]>[]): Discarded => ({
  discarded: rows.map((r, i) => ({
    id: `d${i + 1}`,
    name: "Crassula ovata",
    title: "Pfennigbaum (Crassula ovata)",
    german: "Pfennigbaum",
    image: null,
    ...r,
  })),
  hint: HINT,
});

function Where() {
  const at = useLocation();
  return <output data-testid="where">{at.pathname}</output>;
}

function showBought(list: Bought, onCreateSpecimen?: () => void) {
  return render(
    <MemoryRouter initialEntries={["/collection?view=wishlist&list=bought"]}>
      <BoughtList
        bought={list}
        access={access}
        onReopen={vi.fn()}
        busy={false}
        {...(onCreateSpecimen ? { onCreateSpecimen } : {})}
      />
      <Where />
    </MemoryRouter>,
  );
}
function showDiscarded(list: Discarded, onReopen = vi.fn()) {
  return render(
    <MemoryRouter initialEntries={["/collection?view=wishlist&list=discarded"]}>
      <DiscardedList discarded={list} access={access} onReopen={onReopen} busy={false} />
    </MemoryRouter>,
  );
}

describe("US-WUN-03 · issue 3272 the note above the bought wishes counts them", () => {
  it("US-WUN-03 · issue 3272 above one bought wish it speaks of one", () => {
    showBought(bought([{}]));
    expect(screen.getByText(/^Hinweis\./).textContent).toBe(
      "Hinweis. Er steht nicht mehr in der Wunschliste, bleibt aber hier erhalten.",
    );
  });

  it("US-WUN-03 · issue 3272 above two bought wishes it speaks of them", () => {
    showBought(bought([{}, {}]));
    expect(screen.getByText(/^Hinweis\./).textContent).toBe(
      "Hinweis. Sie stehen nicht mehr in der Wunschliste, bleiben aber hier erhalten.",
    );
  });
});

describe("US-QS-32 · #1945 a bought wish is an object row", () => {
  it("US-QS-32 a row shows the 56 px thumbnail (drawn placeholder), the German name as title and the scientific name italic as its meta line", () => {
    const { container } = showBought(bought([{}]));
    const row = container.querySelector("[data-object-row]") as HTMLElement;
    expect(row.querySelector('[class~="size-[56px]"] svg')).not.toBeNull();
    expect(row.querySelector("[data-row-name]")?.textContent).toBe("Aloe");
    const latin = within(row).getByText("Aloe vera");
    expect(latin.tagName).toBe("I");
    expect(row.querySelectorAll("[data-row-meta]")).toHaveLength(1);
  });

  it("US-QS-32 a wish without a German name shows its scientific name once, italic, and no meta line", () => {
    const { container } = showBought(bought([{ german: null, title: "Aloe vera" }]));
    const row = container.querySelector("[data-object-row]") as HTMLElement;
    expect(within(row).getAllByText("Aloe vera")).toHaveLength(1);
    expect(within(row).getByText("Aloe vera").tagName).toBe("I");
    expect(row.querySelector("[data-row-meta]")).toBeNull();
  });

  it("US-QS-32 a bought wish with a plant is one link to the plant, with the chevron and no button", async () => {
    const { container } = showBought(bought([{ specimenId: "s7" }]));
    const link = screen.getByRole("link");
    expect(link.getAttribute("href")).toBe("/collection/plant/s7");
    expect(link.querySelector("svg.lucide-chevron-right")).not.toBeNull();
    expect(within(container).queryAllByRole("button")).toHaveLength(0);
    await userEvent.click(link);
    expect(screen.getByTestId("where").textContent).toBe("/collection/plant/s7");
  });

  it("US-QS-32 a bought wish with a plant says 'Pflanze angelegt' in its meta line and shows no arrow glyph (WCAG 2.5.3: the name is the visible text)", () => {
    const { container } = showBought(bought([{ specimenId: "s7" }]));
    const link = screen.getByRole("link");
    expect(plain(link.textContent)).toBe("Aloe Aloe vera · Pflanze angelegt");
    expectWholeParts(link, ["Aloe vera ·", "Pflanze angelegt"]);
    expect(link.hasAttribute("aria-label")).toBe(false);
    expect(container.textContent).not.toMatch(/→|Gekauft/);
  });

  it("US-QS-32 · P-08 no purchase date is shown: the data holds none, so none is invented", () => {
    const { container } = showBought(bought([{ specimenId: "s7" }, {}]));
    expect(container.textContent).not.toMatch(/\d{1,2}\.\d{1,2}\.\d{4}|am /);
  });

  it("US-QS-32 a bought wish without a plant is no link: 'Pflanze anlegen' and 'Wieder offen' are its action beside the row", () => {
    const onCreate = vi.fn();
    const { container } = showBought(bought([{}]), onCreate);
    expect(within(container).queryAllByRole("link")).toHaveLength(0);
    const row = container.querySelector("[data-object-row]") as HTMLElement;
    const create = within(row).getByRole("button", { name: "Pflanze anlegen: Aloe (Aloe vera)" });
    const reopen = within(row).getByRole("button", { name: "Wieder offen: Aloe (Aloe vera)" });
    expect(create.textContent).toBe("Pflanze anlegen");
    expect(reopen.textContent).toBe("Wieder offen");
    // The buttons sit beside the row's text, not inside it, and carry no top margin of their own (SG-LIST-03).
    expect(row.querySelector("[data-row-name]")?.contains(create)).toBe(false);
    expect(create.className.split(/\s+/)).not.toContain("mt-2");
    expect(reopen.className.split(/\s+/)).not.toContain("mt-2");
  });

  it("US-WUN-05 · US-QS-32 without a hand-over only 'Wieder offen' is left, tinted", () => {
    const { container } = showBought(bought([{}]));
    expect(within(container).queryByRole("button", { name: /Pflanze anlegen/ })).toBeNull();
    const reopen = within(container).getByRole("button", { name: /^Wieder offen: / });
    expect(reopen.className.split(/\s+/)).toContain("bg-accent");
  });

  it("US-WUN-03 · US-QS-32 'Pflanze anlegen' hands the wish over, 'Wieder offen' brings it back", async () => {
    const onCreate = vi.fn();
    const onReopen = vi.fn();
    render(
      <MemoryRouter>
        <BoughtList
          bought={bought([{}])}
          access={access}
          onCreateSpecimen={onCreate}
          onReopen={onReopen}
          busy={false}
        />
      </MemoryRouter>,
    );
    await userEvent.click(screen.getByRole("button", { name: /^Pflanze anlegen: / }));
    expect(onCreate).toHaveBeenCalledWith({
      id: "b1",
      name: "Aloe vera",
      german: "Aloe",
      title: "Aloe (Aloe vera)",
    });
    await userEvent.click(screen.getByRole("button", { name: /^Wieder offen: / }));
    expect(onReopen).toHaveBeenCalledOnce();
  });

  it("US-QS-32 the list keeps its name for assistive technology", () => {
    showBought(bought([{}, { id: "b2", name: "Cereus", title: "Cereus", german: null }]));
    expect(screen.getByRole("grid", { name: "Gekaufte Wünsche" })).toBeTruthy();
  });
});

describe("US-QS-32 · #1945 the wish photo is the thumbnail", () => {
  const photoServer = () => {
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
    return requested;
  };

  it("US-QS-32 a stored picture is asked as the thumbnail of the wish and shown", async () => {
    const requested = photoServer();
    const { container } = showBought(bought([{ id: "w9", image: STORED }]));
    await waitFor(() =>
      expect(container.querySelector("img")?.getAttribute("src")).toBe("blob:wish"),
    );
    expect(requested).toEqual(["http://api/wishes/w9/image?size=thumb"]);
  });

  it("US-QS-32 · P-05 a picture without a stored copy, or of an address that is no plain https one, asks for nothing", () => {
    const requested = photoServer();
    const { container } = showBought(
      bought([
        { id: "w1", image: { ...STORED, stored: false } },
        { id: "w2", image: { ...STORED, url: "http://upload.example/a.jpg" } },
        { id: "w3", image: { ...STORED, url: "https://user:pw@upload.example/a.jpg" } },
      ]),
    );
    expect(requested).toEqual([]);
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelectorAll('[class~="size-[56px]"] svg')).toHaveLength(3);
  });

  it("US-QS-32 a discarded wish shows its stored picture too", async () => {
    const requested = photoServer();
    const { container } = showDiscarded(discarded([{ id: "w4", image: STORED }]));
    await waitFor(() =>
      expect(container.querySelector("img")?.getAttribute("src")).toBe("blob:wish"),
    );
    expect(requested).toEqual(["http://api/wishes/w4/image?size=thumb"]);
  });
});

describe("US-QS-32 · Q-28 · #1945 a discarded wish is an object row with one action", () => {
  it("US-QS-32 a row shows the thumbnail, the German name, the scientific name italic as meta and no link", () => {
    const { container } = showDiscarded(discarded([{}]));
    const row = container.querySelector("[data-object-row]") as HTMLElement;
    expect(row.querySelector('[class~="size-[56px]"] svg')).not.toBeNull();
    expect(row.querySelector("[data-row-name]")?.textContent).toBe("Pfennigbaum");
    expect(within(row).getByText("Crassula ovata").tagName).toBe("I");
    expect(within(container).queryAllByRole("link")).toHaveLength(0);
  });

  it("US-QS-32 · Q-28 'Wieder offen' is the row's one action, tinted, beside the text and without a margin of its own", async () => {
    const onReopen = vi.fn();
    const { container } = showDiscarded(discarded([{}]), onReopen);
    const row = container.querySelector("[data-object-row]") as HTMLElement;
    const buttons = within(row).getAllByRole("button");
    expect(buttons).toHaveLength(1);
    const reopen = buttons[0] as HTMLElement;
    expect(reopen.getAttribute("aria-label")).toBe("Wieder offen: Pfennigbaum (Crassula ovata)");
    expect(reopen.className.split(/\s+/)).toContain("bg-accent");
    expect(reopen.className.split(/\s+/)).not.toContain("mt-2");
    await userEvent.click(reopen);
    expect(onReopen).toHaveBeenCalledWith({
      id: "d1",
      name: "Crassula ovata",
      german: "Pfennigbaum",
      title: "Pfennigbaum (Crassula ovata)",
    });
  });

  it("US-QS-32 a discarded wish is no text with an arrow glyph and holds no purchase wording", () => {
    const { container } = showDiscarded(discarded([{}]));
    expect(container.textContent).not.toMatch(/→|Gekauft/);
  });
});
