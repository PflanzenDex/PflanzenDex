// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Button } from "@/shared/ui/button";
import { FactGrid, isUnknown, missingText, unknownInEvery } from "./fact-grid";

afterEach(cleanup);

const facts = [
  { label: "Lichtzone", value: "Zone 2" },
  { label: "Substrat", value: null },
  { label: "Schwierigkeit", value: "Leicht" },
  { label: "Schnitt", value: null },
];

describe("US-QS-24 FactGrid", () => {
  it("US-QS-24 renders the known facts as label and value pairs and prints no unknown value", () => {
    const { container } = render(<FactGrid facts={facts} />);
    const dl = container.querySelector("dl") as HTMLElement;
    const pairs = [...dl.querySelectorAll("dt")].map((dt) => [
      dt.textContent,
      dt.nextElementSibling?.textContent,
    ]);
    expect(pairs).toEqual([
      ["Lichtzone", "Zone 2"],
      ["Schwierigkeit", "Leicht"],
    ]);
    expect(screen.queryByText("unbekannt")).toBeNull();
  });

  it("US-QS-32 F-0228 the value breaks only inside a word longer than the column, never break-all", () => {
    const { container } = render(
      <FactGrid facts={[{ label: "Modell", value: "Hersteller-Modell-X" }]} />,
    );
    const dl = container.querySelector("dl") as HTMLElement;
    // The list keeps `anywhere` (it lowers the min-content of the auto label column, issue 1019); the value cell breaks
    // only inside a word longer than the column.
    expect(dl.className.split(" ")).toContain("[overflow-wrap:anywhere]");
    expect(dl.className.split(" ")).toContain("grid-cols-1");
    const value = dl.querySelector("dd") as HTMLElement;
    expect(value.className.split(" ")).toContain("[overflow-wrap:break-word]");
    expect(value.className).not.toContain("break-all");
    expect(dl.className).not.toContain("break-all");
  });

  it("US-QS-24 folds the unknown facts into one line with the count and the German plural", () => {
    render(<FactGrid facts={facts} />);
    expect(screen.getByText("2 Angaben fehlen")).toBeTruthy();
    expect(screen.getAllByText("2 Angaben fehlen")).toHaveLength(1);
  });

  it("US-QS-24 uses the singular for one missing fact", () => {
    render(
      <FactGrid
        facts={[
          { label: "Lichtzone", value: "Zone 2" },
          { label: "Schnitt", value: null },
        ]}
      />,
    );
    expect(screen.getByText("1 Angabe fehlt")).toBeTruthy();
    expect(missingText(12)).toBe("12\u00a0Angaben fehlen");
  });

  it("US-QS-24 the names of the missing facts open behind the count", () => {
    render(<FactGrid facts={facts} />);
    const summary = screen.getByText("2 Angaben fehlen");
    expect(summary.closest("details")?.querySelector("p")?.textContent).toBe("Substrat, Schnitt");
  });

  it("US-QS-24 the summary says what it opens to a screen reader and has the token focus ring", () => {
    const { container } = render(<FactGrid facts={facts} />);
    const summary = container.querySelector("summary") as HTMLElement;
    expect(summary.textContent).toBe("2\u00a0Angaben fehlen (Namen anzeigen)");
    expect(summary.className).toContain("focus-visible:ring-2");
    expect(summary.className).toContain("focus-visible:ring-ring");
    expect(summary.className).toContain("focus-visible:ring-offset-background");
  });

  it("US-QS-32 · SG-ICON-01 the fold's summary keeps 8 px between its text and its chevron (gap-2)", () => {
    const { container } = render(<FactGrid facts={facts} />);
    const tokens = (container.querySelector("summary")?.getAttribute("class") ?? "").split(" ");
    expect(tokens).toContain("inline-flex");
    expect(tokens).toContain("gap-2");
  });

  it("US-QS-32 · SG-TOUCH-01 the fold line keeps 8 px between its wrapped parts (gap-y-2, DS-16)", () => {
    const { container } = render(<FactGrid facts={facts} />);
    const fold = container.querySelector("summary")?.closest("div.flex") as HTMLElement;
    expect(fold.className.split(" ")).toContain("gap-y-2");
    expect(fold.className.split(" ")).not.toContain("gap-y-1");
  });

  it("US-QS-24 the next step is the action of the caller and it fires", async () => {
    const onNext = vi.fn();
    render(
      <FactGrid
        facts={facts}
        next={
          <Button type="button" variant="tinted" onClick={onNext}>
            Ergänzen
          </Button>
        }
      />,
    );
    expect(screen.getByText("·").getAttribute("aria-hidden")).toBe("true");
    await userEvent.click(screen.getByRole("button", { name: "Ergänzen" }));
    expect(onNext).toHaveBeenCalledTimes(1);
  });

  it("US-QS-24 without a next step the fold is the count and its names: no line and no lone dot", () => {
    const { container } = render(<FactGrid facts={facts} />);
    const fold = container.querySelector("details")?.parentElement as HTMLElement;
    expect(fold.textContent).toBe("2\u00a0Angaben fehlen (Namen anzeigen)Substrat, Schnitt");
    expect(screen.queryByText(/Ergänzen/)).toBeNull();
    expect(screen.queryByText("·")).toBeNull();
  });

  it("US-QS-24 without an unknown fact there is no fold line", () => {
    render(<FactGrid facts={[{ label: "Lichtzone", value: "Zone 2" }]} />);
    expect(screen.queryByText(/fehlt|fehlen/)).toBeNull();
    expect(screen.queryByText(/Ergänzen/)).toBeNull();
  });

  it("US-QS-24 with only unknown facts the grid is empty and the fold stays", () => {
    const { container } = render(<FactGrid facts={[{ label: "Schnitt", value: null }]} />);
    expect(container.querySelector("dl")).toBeNull();
    expect(within(container).getByText("1 Angabe fehlt")).toBeTruthy();
  });

  it("US-QS-24 an empty or whitespace-only string is unknown and folds (P-08)", () => {
    const { container } = render(
      <FactGrid
        facts={[
          { label: "Substrat", value: "" },
          { label: "Schnitt", value: "  " },
          { label: "Lichtzone", value: "Zone 2" },
        ]}
      />,
    );
    expect(screen.getByText("2 Angaben fehlen")).toBeTruthy();
    const dl = container.querySelector("dl") as HTMLElement;
    expect([...dl.querySelectorAll("dt")].map((dt) => dt.textContent)).toEqual(["Lichtzone"]);
  });

  it("US-QS-24 undefined and false are unknown as well", () => {
    render(
      <FactGrid
        facts={[
          { label: "Substrat", value: undefined },
          { label: "Schnitt", value: false },
          { label: "Lichtzone", value: "Zone 2" },
        ]}
      />,
    );
    expect(screen.getByText("2 Angaben fehlen")).toBeTruthy();
  });

  it("US-QS-24 a value that is a node is known and printed as it is", () => {
    render(<FactGrid facts={[{ label: "Lichtzone", value: <strong>Zone 2</strong> }]} />);
    expect(screen.getByText("Zone 2").tagName).toBe("STRONG");
  });

  it("US-QS-24 labels that repeat keep their own rows", () => {
    const { container } = render(
      <FactGrid
        facts={[
          { label: "Zone", value: "Zone 1" },
          { label: "Zone", value: "Zone 2" },
        ]}
      />,
    );
    const dl = container.querySelector("dl") as HTMLElement;
    expect([...dl.querySelectorAll("dd")].map((dd) => dd.textContent)).toEqual([
      "Zone 1",
      "Zone 2",
    ]);
  });
});

describe("US-QS-24 isUnknown", () => {
  it("US-QS-24 treats null, undefined, false, empty and whitespace-only strings as unknown", () => {
    expect([null, undefined, false, "", "  ", "\t\n"].map(isUnknown)).toEqual([
      true,
      true,
      true,
      true,
      true,
      true,
    ]);
  });

  it("US-QS-24 keeps zero and real text as known", () => {
    expect([0, "0", "Humus", <span key="x">x</span>].map(isUnknown)).toEqual([
      false,
      false,
      false,
      false,
    ]);
  });
});

describe("US-QS-24 unknownInEvery hides a column that is unknown for every row", () => {
  type Row = { name: string; substrate: string | null; zone: string | null };
  const rows: Row[] = [
    { name: "A", substrate: null, zone: "Zone 1" },
    { name: "B", substrate: null, zone: null },
  ];
  const factsOfRow = (r: Row) => [
    { label: "Substrat", value: r.substrate },
    { label: "Lichtzone", value: r.zone },
  ];

  it("US-QS-24 names the labels that no row knows and keeps the others", () => {
    expect(unknownInEvery(rows, factsOfRow)).toEqual(["Substrat"]);
  });

  it("US-QS-24 with one known value in any row the column stays", () => {
    const more = [...rows, { name: "C", substrate: "Humus", zone: null }];
    expect(unknownInEvery(more, factsOfRow)).toEqual([]);
  });

  it("US-QS-24 a whitespace-only value in every row still counts as unknown", () => {
    const blank = rows.map((r) => ({ ...r, substrate: "  " }));
    expect(unknownInEvery(blank, factsOfRow)).toEqual(["Substrat"]);
  });

  it("US-QS-24 without rows nothing is hidden", () => {
    expect(unknownInEvery([] as Row[], factsOfRow)).toEqual([]);
  });
});

describe("US-QS-15 FactGrid at a large text size (DS-61, NFR-13, issue 1180)", () => {
  it("US-QS-15 a label stands above its value by default and beside it only from 12 rem of box width", () => {
    const { container } = render(<FactGrid facts={facts} />);
    const dl = container.querySelector("dl") as HTMLElement;
    expect(dl.className).toContain("grid-cols-1");
    expect(dl.className).toContain("@min-[12rem]:grid-cols-[auto_minmax(0,1fr)]");
  });

  it("US-QS-15 the stacking follows the box, not the window: the wrapper is the container of the query", () => {
    const { container } = render(<FactGrid facts={facts} />);
    const wrapper = container.querySelector("dl")?.parentElement as HTMLElement;
    expect(wrapper.className).toContain("@container");
  });

  it("US-QS-15 the summary of the fold is a positioned box, so its screen-reader text stays inside it", () => {
    const { container } = render(<FactGrid facts={facts} />);
    const summary = container.querySelector("summary") as HTMLElement;
    expect(summary.className).toContain("relative");
    expect(summary.querySelector(".sr-only")?.textContent).toBe(" (Namen anzeigen)");
  });
});

describe("US-QS-32 FactGrid with unknown facts as rows (species page, issue 1985)", () => {
  it("US-QS-32 an unknown fact keeps its place as a row with 'unbekannt' and there is no fold line", () => {
    const { container } = render(<FactGrid facts={facts} unknownRows />);
    const dl = container.querySelector("dl") as HTMLElement;
    const pairs = [...dl.querySelectorAll("dt")].map((dt) => [
      dt.textContent,
      dt.nextElementSibling?.textContent,
    ]);
    expect(pairs).toEqual([
      ["Lichtzone", "Zone 2"],
      ["Substrat", "unbekannt"],
      ["Schwierigkeit", "Leicht"],
      ["Schnitt", "unbekannt"],
    ]);
    expect(container.querySelector("details")).toBeNull();
    expect(container.textContent).not.toContain("Angaben fehlen");
  });

  it("US-QS-32 only unknown facts are still rows, never an empty grid", () => {
    render(<FactGrid facts={[{ label: "Schnitt", value: "" }]} unknownRows />);
    expect(screen.getByText("unbekannt").tagName).toBe("DD");
  });
});
