// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AccountIdProvider } from "@/shared/data";
import {
  readRecentSearches,
  writeRecentSearches,
} from "@/shared/platform/browser/recent-searches/recent-searches";
import { SpeciesStep, type SpeciesLookup } from "./species-step";
import { hasErrorMark } from "@/shared/testing/refusal-mark";

afterEach(cleanup);

const lookup: SpeciesLookup = {
  search: vi.fn(() => Promise.resolve({ ok: true as const, value: [] })),
  load: vi.fn(),
};

function Step() {
  const [text, setText] = useState("");
  return (
    <SpeciesStep
      lookup={lookup}
      api="/api"
      token={() => Promise.resolve("t")}
      text={text}
      onText={setText}
      onPick={() => undefined}
      onCatalog={() => undefined}
    />
  );
}

describe("SpeciesStep search field (US-ONB-01, US-QS-24, issue 1094)", () => {
  it("US-ONB-01 offers 'Suche leeren' only with text; it clears the field and refocuses it", async () => {
    const user = userEvent.setup();
    render(<Step />);
    const field = screen.getByLabelText("Art") as HTMLInputElement;
    expect(screen.queryByRole("button", { name: "Suche leeren" })).toBeNull();
    await user.type(field, "Monstera");
    await user.click(screen.getByRole("button", { name: "Suche leeren" }));
    expect(field.value).toBe("");
    expect(document.activeElement).toBe(field);
  });
});

function StepWithCatalog(props: { onCatalog: () => void }) {
  const [text, setText] = useState("");
  return (
    <SpeciesStep
      lookup={lookup}
      api="/api"
      token={() => Promise.resolve("t")}
      text={text}
      onText={setText}
      onPick={() => undefined}
      onCatalog={props.onCatalog}
    />
  );
}

describe("US-QS-32 · issue 1964 the species field of the first plant", () => {
  it("US-QS-32 · issue 1964 the field is named 'Art' and shows the example placeholder", () => {
    render(<Step />);
    const field = screen.getByLabelText("Art") as HTMLInputElement;
    expect(field.getAttribute("placeholder")).toBe("z. B. Monstera oder Fensterblatt");
  });

  it("US-QS-32 · issue 1964 a name without a hit says one line with the query, and 'Art vorschlagen' sits below it", async () => {
    const onCatalog = vi.fn();
    render(<StepWithCatalog onCatalog={onCatalog} />);
    await userEvent.type(screen.getByLabelText("Art"), "Zzz");
    const line = "Keine Art für „Zzz“ gefunden.";
    expect(await screen.findByText(line)).toBeTruthy();
    // The screen reader hears the same line: the status element is the line itself.
    expect(screen.getByRole("status").textContent).toBe(line);
    await userEvent.click(screen.getByRole("button", { name: "Art vorschlagen" }));
    expect(onCatalog).toHaveBeenCalledTimes(1);
  });
});

const FENSTERBLATT = { id: "sp1", latinName: "Monstera deliciosa", germanName: "Fensterblatt" };
const NO_GERMAN = { id: "sp2", latinName: "Monstera adansonii", germanName: null };
const SAME_NAME = {
  id: "sp3",
  latinName: "Pilea peperomioides",
  germanName: "Pilea peperomioides",
};

function StepWithHits(props: { onPick?: (s: unknown) => void; load?: SpeciesLookup["load"] }) {
  const [text, setText] = useState("");
  const withHits: SpeciesLookup = {
    search: () =>
      Promise.resolve({ ok: true as const, value: [FENSTERBLATT, NO_GERMAN, SAME_NAME] as never }),
    load:
      props.load ?? (() => Promise.resolve({ ok: true as const, value: FENSTERBLATT as never })),
  };
  return (
    <SpeciesStep
      lookup={withHits}
      api="/api"
      token={() => Promise.resolve("t")}
      text={text}
      onText={setText}
      onPick={props.onPick ?? (() => undefined)}
      onCatalog={() => undefined}
    />
  );
}

describe("US-QS-32 · F-0181 the suggestions of the first plant are rows of one flat group (Q-76, SG-LIST-03)", () => {
  it("US-QS-32 · F-0181 a suggestion is a row: the German name is the title and the scientific name stands in italics on the meta line", async () => {
    render(<StepWithHits />);
    await userEvent.type(screen.getByLabelText("Art"), "Monstera");
    const list = await screen.findByRole("list", { name: "Treffer" });
    const row = within(list).getByRole("button", { name: /Fensterblatt/ });
    expect(row.textContent).toContain("Fensterblatt");
    const scientific = within(row).getByText("Monstera deliciosa");
    expect(scientific.tagName).toBe("I");
    // One flat group, not a pill per species (SG-SHAPE-03, SG-SHAPE-06): no filled button among the suggestions.
    expect(within(list).getAllByRole("listitem")).toHaveLength(3);
  });

  it("US-QS-32 · F-0181 · Q-76 a species without a German name has its scientific name alone, in italics, as the title; a German name equal to it counts as none", async () => {
    render(<StepWithHits />);
    await userEvent.type(screen.getByLabelText("Art"), "Monstera");
    const list = await screen.findByRole("list", { name: "Treffer" });
    const alone = within(list).getByRole("button", { name: "Monstera adansonii" });
    expect(within(alone).getAllByText("Monstera adansonii")).toHaveLength(1);
    expect(within(alone).getByText("Monstera adansonii").tagName).toBe("I");
    const same = within(list).getByRole("button", { name: "Pilea peperomioides" });
    expect(within(same).getAllByText("Pilea peperomioides")).toHaveLength(1);
  });

  it("US-QS-32 · F-0181 a tap on a row loads the species and hands it on at once: no second tap, no picked state", async () => {
    const onPick = vi.fn();
    const load = vi.fn(() => Promise.resolve({ ok: true as const, value: FENSTERBLATT as never }));
    render(<StepWithHits onPick={onPick} load={load} />);
    await userEvent.type(screen.getByLabelText("Art"), "Monstera");
    const list = await screen.findByRole("list", { name: "Treffer" });
    const rows = within(list).getAllByRole("button");
    for (const row of rows) expect(row.getAttribute("aria-pressed")).toBeNull();
    await userEvent.click(rows[0] as HTMLElement);
    expect(load).toHaveBeenCalledWith("/api", "t", "sp1");
    expect(onPick).toHaveBeenCalledWith(FENSTERBLATT);
    expect(screen.queryByRole("button", { name: "Weiter" })).toBeNull();
  });

  it("US-QS-32 · F-0181 · P-10 a species that cannot be loaded says so in place and goes nowhere", async () => {
    const onPick = vi.fn();
    const load = vi.fn(() =>
      Promise.resolve({ ok: false as const, error: { code: "server.error" } }),
    );
    render(<StepWithHits onPick={onPick} load={load} />);
    await userEvent.type(screen.getByLabelText("Art"), "Monstera");
    const list = await screen.findByRole("list", { name: "Treffer" });
    await userEvent.click(within(list).getAllByRole("button")[0] as HTMLElement);
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(onPick).not.toHaveBeenCalled();
  });

  it("US-QS-32 · F-0181 Enter in the field with hits picks nothing and does no harm", async () => {
    const onPick = vi.fn();
    render(<StepWithHits onPick={onPick} />);
    await userEvent.type(screen.getByLabelText("Art"), "Monstera");
    await screen.findByRole("list", { name: "Treffer" });
    await userEvent.type(screen.getByLabelText("Art"), "{Enter}");
    expect(onPick).not.toHaveBeenCalled();
    expect((screen.getByLabelText("Art") as HTMLInputElement).value).toBe("Monstera");
  });

  it("US-QS-32 · Q-118 the step asks no question above the field: the heading is for the screen reader when `headingHidden`, and 'Welche Pflanze?' is not a text of the step", () => {
    render(
      <SpeciesStep
        lookup={lookup}
        api="/api"
        token={() => Promise.resolve("t")}
        text=""
        onText={() => undefined}
        onPick={() => undefined}
        onCatalog={() => undefined}
        title="Art wählen"
        headingHidden
        stepLabel="Schritt 1 von 2"
      />,
    );
    const heading = screen.getByRole("heading", { level: 2, name: "Schritt 1 von 2: Art wählen" });
    expect(heading.className).toContain("sr-only");
    expect(screen.queryByText(/Welche Pflanze/)).toBeNull();
  });
});

describe("US-QS-32 · SG-STATE-03 a failed plant search of the first plant", () => {
  it("US-QS-32 · SG-STATE-03 it is the error notice with its mark, and 'Erneut versuchen' searches the same text again", async () => {
    const search = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, error: { code: "server.error" } })
      .mockResolvedValue({ ok: true, value: [FENSTERBLATT] });
    const failing: SpeciesLookup = { search, load: vi.fn() };
    const token = () => Promise.resolve("t");
    function Searching() {
      const [text, setText] = useState("");
      return (
        <SpeciesStep
          lookup={failing}
          api="/api"
          token={token}
          text={text}
          onText={setText}
          onPick={() => undefined}
          onCatalog={() => undefined}
        />
      );
    }
    render(<Searching />);
    await userEvent.type(screen.getByLabelText("Art"), "Monstera");
    const alert = await screen.findByRole("alert");
    expect(hasErrorMark(alert)).toBe(true);
    await userEvent.click(within(alert).getByRole("button", { name: "Erneut versuchen" }));
    expect(await screen.findByRole("list", { name: "Treffer" })).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(search).toHaveBeenLastCalledWith("/api", "t", "Monstera");
  });
});

describe("US-ENT-13 the recent searches of the plant search of the introduction", () => {
  afterEach(() => window.localStorage.clear());

  const inAccount = () =>
    render(
      <AccountIdProvider account="acc-1">
        <StepWithHits />
      </AccountIdProvider>,
    );

  it("US-ENT-13 shows the list under the empty field and hides it while the field holds text", async () => {
    writeRecentSearches("acc-1", ["Aloe"]);
    inAccount();
    expect(screen.getByRole("heading", { name: "Zuletzt gesucht", level: 3 })).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Aloe" }));
    expect((screen.getByLabelText("Art") as HTMLInputElement).value).toBe("Aloe");
    expect(screen.queryByRole("heading", { name: "Zuletzt gesucht" })).toBeNull();
  });

  it("US-ENT-13 choosing a hit counts as opening it: the query is saved", async () => {
    inAccount();
    await userEvent.type(screen.getByLabelText("Art"), "Monstera");
    await userEvent.click(await screen.findByRole("button", { name: /Fensterblatt/ }));
    await vi.waitFor(() => expect(readRecentSearches("acc-1")).toEqual(["Monstera"]));
  });

  it("US-ENT-13 a hit whose species cannot be loaded is not opened: nothing is saved", async () => {
    render(
      <AccountIdProvider account="acc-1">
        <StepWithHits
          load={() => Promise.resolve({ ok: false, error: { code: "species.not_found" } })}
        />
      </AccountIdProvider>,
    );
    await userEvent.type(screen.getByLabelText("Art"), "Monstera");
    await userEvent.click(await screen.findByRole("button", { name: /Fensterblatt/ }));
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(readRecentSearches("acc-1")).toEqual([]);
  });
});
