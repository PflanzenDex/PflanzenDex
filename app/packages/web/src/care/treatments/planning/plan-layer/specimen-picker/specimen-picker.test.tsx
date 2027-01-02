// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useForm } from "react-hook-form";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it } from "vitest";
import { Form } from "@/shared/ui/form";
import type { TreatableSpecimen } from "../../../../shared/api/treatments-api";
import { treatmentDefaults, type TreatmentFields } from "../../../../shared/schemas";
import { SpecimenPicker } from "./specimen-picker";

afterEach(cleanup);

const few: TreatableSpecimen[] = [
  { id: "p1", name: "Monstera", location: "Fenster" },
  { id: "p2", name: "Aloe", location: "Bad" },
  { id: "p3", name: "Efeu", location: null },
];
/** Search and location filter show only above 8 plants (F-0101): six more plants make nine. */
const specimens: TreatableSpecimen[] = [
  ...few,
  ...Array.from({ length: 6 }, (_, i) => ({
    id: `q${i}`,
    name: `Zimmerpflanze ${i + 1}`,
    location: "Fenster",
  })),
];

function Harness(props: { list?: TreatableSpecimen[] }) {
  const form = useForm<TreatmentFields>({ defaultValues: treatmentDefaults("2026-11-19") });
  return (
    <MemoryRouter>
      <Form {...form}>
        <SpecimenPicker control={form.control} specimens={props.list ?? specimens} />
      </Form>
    </MemoryRouter>
  );
}

describe("US-BEH-01 · F-0101 · F-0109 the pick list of the plan", () => {
  it("US-BEH-01 · F-0101 up to 8 plants show no search and no location filter", () => {
    render(<Harness list={few} />);
    expect(screen.queryByRole("searchbox")).toBeNull();
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(screen.getAllByRole("checkbox")).toHaveLength(3);
  });

  it("US-BEH-01 · F-0077 above 8 plants search and location have a visible label", () => {
    render(<Harness />);
    const search = screen.getByRole("searchbox", { name: "Pflanze suchen" });
    expect(screen.getByText("Pflanze suchen", { selector: "label" }).getAttribute("for")).toBe(
      search.id,
    );
  });

  it("US-BEH-01 · F-0109 a plant is a row with a thumbnail, its name, its location and a check mark that follows the box", async () => {
    render(<Harness list={few} />);
    const box = screen.getByRole("checkbox", { name: /Aloe/ });
    const row = box.closest("label") as HTMLElement;
    expect(row.querySelector("[data-object-placeholder], svg")).not.toBeNull();
    expect(row.textContent).toContain("Aloe");
    expect(row.textContent).toContain("Bad");
    expect(screen.getByRole("checkbox", { name: /Efeu/ }).closest("label")?.textContent).toContain(
      "Standort unbekannt",
    );
    expect((box as HTMLInputElement).checked).toBe(false);
    await userEvent.click(row);
    expect((box as HTMLInputElement).checked).toBe(true);
  });
});

const names = (latin: string, german: string) => ({
  speciesName: german,
  speciesLatinName: latin,
  speciesGermanName: german,
});
const titled: TreatableSpecimen[] = [
  {
    id: "o1",
    name: "Aloe vera – Fred",
    marker: "Fred",
    location: "Bad",
    ...names("Aloe vera", "Echte Aloe"),
  },
  {
    id: "o2",
    name: "Monstera deliciosa",
    marker: null,
    location: "Bad",
    ...names("Monstera deliciosa", "Fensterblatt"),
  },
  ...specimens,
];
const rowOf = (name: RegExp) =>
  screen.getByRole("checkbox", { name }).closest("label") as HTMLElement;

describe("US-BEH-01 · SG-TYPE-08 a plant is titled as in the Sammlung", () => {
  it("US-BEH-01 · SG-TYPE-08 an own name is the title and the species stands on the meta line before the location", () => {
    render(<Harness list={titled} />);
    expect(screen.getByText("Fred")).toBeTruthy();
    const row = rowOf(/Fred/).textContent?.replaceAll("\u00a0", " ");
    expect(row).toContain("Echte Aloe · Bad");
    expect(row).not.toContain("Aloe vera – Fred");
  });

  it("US-BEH-01 · SG-TYPE-08 a plant without an own name shows its name once, the scientific one in italics", () => {
    render(<Harness list={titled} />);
    const row = rowOf(/Monstera deliciosa/);
    expect(row.querySelector("i")?.textContent).toBe("Monstera deliciosa");
    expect(row.textContent).not.toContain("Fensterblatt");
  });

  it.each(["Fred", "Echte Aloe", "Aloe vera"])(
    "US-BEH-01 the search finds a plant by its own name and by its species: %s",
    async (query) => {
      render(<Harness list={titled} />);
      await userEvent.type(screen.getByRole("searchbox", { name: "Pflanze suchen" }), query);
      expect(screen.getByRole("checkbox", { name: /Fred/ })).toBeTruthy();
      expect(screen.queryByRole("checkbox", { name: /Efeu/ })).toBeNull();
    },
  );

  it("US-BEH-01 the line of the chosen plants keeps the full name", async () => {
    render(<Harness list={titled} />);
    await userEvent.click(rowOf(/Fred/));
    expect(screen.getByText(/Aloe vera – Fred/)).toBeTruthy();
  });
});

describe("US-QS-32 · SG-SEARCH-01 the search of the plant picker", () => {
  it("US-QS-32 · SG-SEARCH-01 the search field is named 'Pflanze suchen', shows an example and comes before the location filter", () => {
    render(<Harness />);
    const search = screen.getByRole("searchbox", { name: "Pflanze suchen" });
    expect(search.getAttribute("placeholder")).toBe("Name oder Gattung");
    const place = screen.getByRole("combobox", { name: "Standort" });
    expect(search.compareDocumentPosition(place) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("US-QS-32 · SG-SEARCH-01 the search still narrows the plants while typing", async () => {
    render(<Harness />);
    await userEvent.type(screen.getByRole("searchbox", { name: "Pflanze suchen" }), "Mon");
    expect(screen.getByRole("checkbox", { name: /Monstera/ })).toBeTruthy();
    expect(screen.queryByRole("checkbox", { name: /Aloe/ })).toBeNull();
  });
});

describe("US-QS-32 · issue 1960 the location filter", () => {
  it("US-QS-32 · issue 1960 the location is a visible field 'Standort' and full width, so 'Alle Standorte' is never cut", () => {
    render(<Harness />);
    const place = screen.getByRole("combobox", { name: "Standort" });
    const label = screen.getByText("Standort", { selector: "label" });
    expect(label.getAttribute("for")).toBe(place.id);
    expect(place.className.split(" ")).toContain("w-full");
    expect(place.className.split(" ")).not.toContain("w-36");
    expect(screen.getByRole("option", { name: "Alle Standorte" })).toBeTruthy();
  });

  it("US-QS-32 · issue 1960 the location filter narrows the plants to that location", () => {
    render(<Harness />);
    fireEvent.change(screen.getByRole("combobox", { name: "Standort" }), {
      target: { value: "Bad" },
    });
    expect(screen.getByRole("checkbox", { name: /Aloe/ })).toBeTruthy();
    expect(screen.queryByRole("checkbox", { name: /Monstera/ })).toBeNull();
  });
});
