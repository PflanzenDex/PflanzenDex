// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AccountIdProvider } from "@/shared/data";
import {
  readRecentSearches,
  writeRecentSearches,
} from "@/shared/platform/browser/recent-searches/recent-searches";
import { SpeciesPick } from "./species-pick";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const json = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));
const token = async () => "tok";

function renderPick(over: Partial<Parameters<typeof SpeciesPick>[0]> = {}) {
  const props = {
    api: "http://api",
    token,
    chosen: null,
    error: null,
    onPick: vi.fn(),
    onOwnName: vi.fn(),
    onChange: vi.fn(),
    ...over,
  };
  render(<SpeciesPick {...props} />);
  return props;
}

describe("US-QS-32 · issue 1964 the species search tells no hit from a failed search", () => {
  it("US-QS-32 · issue 1964 a search without a hit names the query and offers the own name and the catalog", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => json(200, { species: [], more: false })),
    );
    const { onOwnName } = renderPick();
    await userEvent.type(screen.getByRole("searchbox"), "Zzz");
    expect(await screen.findByText("Keine Art für „Zzz“ gefunden.")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Als eigenen Wunsch übernehmen" }));
    expect(onOwnName).toHaveBeenCalledWith("Zzz");
    expect(screen.getByRole("link", { name: "Art vorschlagen" }).getAttribute("href")).toBe(
      "/discover?view=catalog&sheet=propose",
    );
  });

  it("US-QS-32 · issue 1964 while the search runs, no 'no hit' line shows yet", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise<Response>(() => {})),
    );
    renderPick();
    await userEvent.type(screen.getByRole("searchbox"), "Zzz");
    // Longer than the 250 ms pause before the request: a pending request is not a search without hits.
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(screen.queryByText(/Keine Art für/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Als eigenen Wunsch übernehmen" })).toBeNull();
  });

  it("US-QS-32 · issue 1964 a failed search says so, and 'Erneut versuchen' repeats it", async () => {
    const fetchFn = vi
      .fn()
      .mockImplementationOnce(() => json(500, {}))
      .mockImplementationOnce(() =>
        json(200, {
          species: [{ id: "sp9", latinName: "Epipremnum aureum", germanName: "Efeutute" }],
          more: false,
        }),
      );
    vi.stubGlobal("fetch", fetchFn);
    renderPick();
    await userEvent.type(screen.getByRole("searchbox"), "Epip");
    expect(await screen.findByText("Suche nicht möglich.")).toBeTruthy();
    expect(screen.queryByText(/Keine Art für/)).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Erneut versuchen" }));
    expect(await screen.findByRole("button", { name: /Epipremnum aureum/ })).toBeTruthy();
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });
});

describe("US-QS-32 · F-0171 the pick shows as the value of its field, with 'Art ändern'", () => {
  const chosen = { latin: "Ficus lyrata", german: "Geigenfeige" };

  it("US-QS-32 · F-0171 · F-0174 · Q-76 a picked species is titled by its German name at 16 px, the scientific name in italics on the line below, and no search field", () => {
    renderPick({ chosen });
    const title = screen.getByText("Geigenfeige");
    const latin = screen.getByText("Ficus lyrata");
    expect(title.className.split(/\s+/)).toContain("text-base");
    expect(title.textContent).toBe("Geigenfeige");
    expect(latin.tagName).toBe("I");
    expect(title.nextElementSibling?.contains(latin)).toBe(true);
    // Title and meta line are 4 px apart, by the layout part of two lines (SG-SHAPE-07).
    expect(title.parentElement?.className.split(/\s+/)).toEqual(
      expect.arrayContaining(["flex-col", "gap-1"]),
    );
    expect(screen.queryByRole("searchbox")).toBeNull();
    expect(screen.getByText("Art")).toBeTruthy();
  });

  it("US-QS-32 · F-0174 · Q-76 · P-08 without a German name the scientific name alone is the title, in italics", () => {
    renderPick({ chosen: { latin: "Ficus lyrata", german: null } });
    const latin = screen.getByText("Ficus lyrata");
    expect(latin.tagName).toBe("I");
    const title = latin.parentElement as HTMLElement;
    expect(title.className.split(/\s+/)).toContain("text-base");
    expect(title.nextElementSibling).toBeNull();
  });

  it("US-QS-32 · F-0171 a long name wraps in its column and 'Art ändern' stays beside it", () => {
    renderPick({ chosen });
    const change = screen.getByRole("button", { name: "Art ändern" });
    // The row never wraps and the button never gives way, so the name's column takes the breaks.
    expect(change.parentElement?.className.split(/\s+/)).not.toContain("flex-wrap");
    expect(change.className.split(/\s+/)).toContain("shrink-0");
  });

  it("US-QS-32 · F-0171 'Art ändern' is a plain button of its own and hands the change to the form", async () => {
    const { onChange } = renderPick({ chosen });
    const change = screen.getByRole("button", { name: "Art ändern" });
    expect(change.className).toContain("text-primary");
    await userEvent.click(change);
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("US-QS-32 · SG-FORM-03 a refusal of the picked species stands at the pick and is named by the button", () => {
    renderPick({ chosen, error: "Einen Wunsch mit diesem Namen gibt es schon." });
    const alert = screen.getByRole("alert");
    expect(alert.textContent).toBe("Einen Wunsch mit diesem Namen gibt es schon.");
    expect(
      screen.getByRole("button", { name: "Art ändern" }).getAttribute("aria-describedby"),
    ).toBe(alert.id);
  });
});

describe("US-QS-32 · SG-FORM-03 the missing species is said at 'Art suchen'", () => {
  it("US-QS-32 the search field is invalid and described by the error line", () => {
    renderPick({ error: "Wähle eine Art oder gib einen eigenen Namen ein." });
    const search = screen.getByRole("searchbox", { name: "Art suchen" });
    const alert = screen.getByRole("alert");
    expect(search.getAttribute("aria-invalid")).toBe("true");
    expect(search.getAttribute("aria-describedby")).toBe(alert.id);
    expect(alert.textContent).toBe("Wähle eine Art oder gib einen eigenen Namen ein.");
  });

  it("US-QS-32 without an error the field is not marked and there is no alert", () => {
    renderPick();
    expect(screen.getByRole("searchbox").getAttribute("aria-invalid")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("US-QS-32 a tap on a hit hands the species over and empties the search", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        json(200, {
          species: [{ id: "sp1", latinName: "Ficus lyrata", germanName: "Geigenfeige" }],
          more: false,
        }),
      ),
    );
    const { onPick } = renderPick();
    await userEvent.type(screen.getByRole("searchbox"), "Ficus");
    const hit = await screen.findByRole("button", { name: /Ficus lyrata/ });
    // #2175 · SG-TYPE-08: the German name leads, the scientific one follows in italics.
    expect(hit.textContent).toBe("Geigenfeige (Ficus lyrata)");
    expect(within(hit).getByText("Ficus lyrata").tagName).toBe("I");
    await userEvent.click(hit);
    expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ latinName: "Ficus lyrata" }));
    expect((screen.getByRole("searchbox") as HTMLInputElement).value).toBe("");
  });
});

describe("US-ENT-13 the recent searches of the species search of the wish form", () => {
  afterEach(() => window.localStorage.clear());

  const aloe = { id: "a1", latinName: "Aloe vera", germanName: "Echte Aloe" };
  const inAccount = () => {
    const onPick = vi.fn();
    vi.stubGlobal(
      "fetch",
      vi.fn(() => json(200, { species: [aloe], more: false })),
    );
    render(
      <AccountIdProvider account="acc-1">
        <SpeciesPick
          api="http://api"
          token={token}
          chosen={null}
          error={null}
          onPick={onPick}
          onOwnName={vi.fn()}
          onChange={vi.fn()}
        />
      </AccountIdProvider>,
    );
    return onPick;
  };

  it("US-ENT-13 shows the list under the empty field; a tap on an entry searches for it", async () => {
    writeRecentSearches("acc-1", ["Aloe"]);
    inAccount();
    expect(screen.getByRole("heading", { name: "Zuletzt gesucht", level: 3 })).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Aloe" }));
    expect((screen.getByRole("searchbox") as HTMLInputElement).value).toBe("Aloe");
    expect(screen.queryByRole("heading", { name: "Zuletzt gesucht" })).toBeNull();
    expect(await screen.findByRole("button", { name: /Aloe vera/ })).toBeTruthy();
  });

  it("US-ENT-13 choosing a hit counts as opening it: the query is saved and the list is back", async () => {
    const onPick = inAccount();
    await userEvent.type(screen.getByRole("searchbox"), "Echte");
    await userEvent.click(await screen.findByRole("button", { name: /Aloe vera/ }));
    expect(onPick).toHaveBeenCalled();
    expect(readRecentSearches("acc-1")).toEqual(["Echte"]);
    expect(screen.getByRole("button", { name: "Echte" })).toBeTruthy();
  });

  it("US-ENT-13 clearing the field brings the list back", async () => {
    writeRecentSearches("acc-1", ["Aloe"]);
    inAccount();
    await userEvent.type(screen.getByRole("searchbox"), "Echte");
    expect(screen.queryByRole("heading", { name: "Zuletzt gesucht" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Suche leeren" }));
    expect(screen.getByRole("button", { name: "Aloe" })).toBeTruthy();
  });
});
