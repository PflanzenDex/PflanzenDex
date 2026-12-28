// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { EquipmentInput, EquipmentRow } from "../equipment-api";
import { EquipmentForm } from "./equipment-form";
import { kindFill } from "./kind-fill";
import { fieldsOfRow, toChangeInput, type ChangeInput } from "./row-fields";

// US-BES-19: the pot fields of the equipment form (DM-EQU-05), through the form the keeper fills in. An unknown value
// is sent as unknown (null, P-08); the pot fields go to a pot only.
afterEach(cleanup);

function renderForm() {
  const onSend = vi.fn<(input: EquipmentInput) => Promise<boolean>>(async () => true);
  render(<EquipmentForm zones={[]} running={false} message={null} error={null} onSend={onSend} />);
  return onSend;
}

const save = () => userEvent.click(screen.getByRole("button", { name: "Gerät sichern" }));

describe("US-BES-19 the pot fields of the equipment form", () => {
  it("US-BES-19 the pot fields show for the type Topf only", async () => {
    renderForm();
    expect(screen.queryByLabelText("Durchmesser (optional)")).toBeNull();
    await userEvent.selectOptions(screen.getByLabelText("Art"), "Pot");
    expect(screen.getByLabelText("Durchmesser (optional)")).toBeTruthy();
    expect(screen.getByLabelText("Höhe (optional)")).toBeTruthy();
    expect(screen.getByLabelText("Material (optional)")).toBeTruthy();
    expect(screen.getByLabelText("Abfluss (optional)")).toBeTruthy();
    await userEvent.selectOptions(screen.getByLabelText("Art"), "Sensor");
    expect(screen.queryByLabelText("Durchmesser (optional)")).toBeNull();
    expect(screen.queryByLabelText("Abfluss (optional)")).toBeNull();
  });

  it("US-BES-19 · P-08 a pot with nothing known sends its size and material as null and drainage Unbekannt as null", async () => {
    const onSend = renderForm();
    await userEvent.selectOptions(screen.getByLabelText("Art"), "Pot");
    await userEvent.type(screen.getByLabelText("Name"), "Blauer Topf");
    await save();
    await waitFor(() => expect(onSend).toHaveBeenCalledTimes(1));
    expect(onSend).toHaveBeenCalledWith(
      {
        type: "Pot",
        name: "Blauer Topf",
        diameterCm: null,
        heightCm: null,
        material: null,
        drainage: null,
      },
      expect.anything(),
    );
  });

  it("US-BES-19 a pot sends its size with a decimal comma, its material and its drainage", async () => {
    const onSend = renderForm();
    await userEvent.selectOptions(screen.getByLabelText("Art"), "Pot");
    await userEvent.type(screen.getByLabelText("Name"), "Blauer Topf");
    await userEvent.type(screen.getByLabelText("Durchmesser (optional)"), "12,5");
    await userEvent.type(screen.getByLabelText("Höhe (optional)"), "20");
    await userEvent.type(screen.getByLabelText("Material (optional)"), "Terrakotta");
    await userEvent.selectOptions(screen.getByLabelText("Abfluss (optional)"), "yes");
    await save();
    await waitFor(() => expect(onSend).toHaveBeenCalledTimes(1));
    expect(onSend).toHaveBeenCalledWith(
      {
        type: "Pot",
        name: "Blauer Topf",
        diameterCm: 12.5,
        heightCm: 20,
        material: "Terrakotta",
        drainage: true,
      },
      expect.anything(),
    );
  });

  it("US-BES-19 another type sends no pot field, even one typed before the type changed", async () => {
    const onSend = renderForm();
    await userEvent.selectOptions(screen.getByLabelText("Art"), "Pot");
    await userEvent.type(screen.getByLabelText("Durchmesser (optional)"), "0");
    await userEvent.selectOptions(screen.getByLabelText("Art"), "Sensor");
    await userEvent.type(screen.getByLabelText("Name"), "Feuchtesensor");
    await save();
    await waitFor(() => expect(onSend).toHaveBeenCalledTimes(1));
    expect(onSend).toHaveBeenCalledWith(
      { type: "Sensor", name: "Feuchtesensor" },
      expect.anything(),
    );
  });

  it("US-BES-19 · P-03 a size outside 1 to 300 cm is refused in its field before anything is sent", async () => {
    const onSend = renderForm();
    await userEvent.selectOptions(screen.getByLabelText("Art"), "Pot");
    await userEvent.type(screen.getByLabelText("Name"), "Blauer Topf");
    await userEvent.type(screen.getByLabelText("Durchmesser (optional)"), "0");
    await save();
    expect(
      await screen.findByText(
        "Gib eine Größe von 1 bis 300 cm an, höchstens mit einer Nachkommastelle.",
      ),
    ).toBeTruthy();
    expect(onSend).not.toHaveBeenCalled();
  });

  it("US-QS-32 · SG-FORM-01 the pot labels carry no unit, the units stand as suffixes, the optional fields say so and the range only in the error", async () => {
    renderForm();
    await userEvent.selectOptions(screen.getByLabelText("Art"), "Pot");
    expect(screen.queryByLabelText(/\(cm\)/)).toBeNull();
    expect(screen.getByText("Angaben zum Topf")).toBeTruthy();
    // The unit stands inside each size field; the range rule is not a hint any more.
    expect(screen.getAllByText("cm")).toHaveLength(2);
    expect(screen.queryByText(/Eine Zahl von 1 bis 300/)).toBeNull();
    await userEvent.type(screen.getByLabelText("Durchmesser (optional)"), "0");
    await save();
    expect(
      await screen.findByText(
        "Gib eine Größe von 1 bis 300 cm an, höchstens mit einer Nachkommastelle.",
      ),
    ).toBeTruthy();
  });

  it("US-QS-32 · SG-FORM-01 a lamp keeps its light zone unmarked, since the zone is required", async () => {
    renderForm();
    await userEvent.selectOptions(screen.getByLabelText("Art"), "Lamp");
    expect(screen.getByLabelText("Lichtzone")).toBeTruthy();
    expect(screen.queryByLabelText("Lichtzone (optional)")).toBeNull();
  });
});

describe("US-QS-03 · P-10 the refusal of a key conflict in the equipment form", () => {
  it("US-QS-03 the dismiss of the write layer shows as 'Hinweis schließen' and the click calls it; another refusal shows none", async () => {
    const dismiss = vi.fn();
    const { rerender } = render(
      <EquipmentForm
        zones={[]}
        running={false}
        message={null}
        error={{ code: "idempotency.key_conflict", text: "x", dismiss }}
        onSend={vi.fn(async () => true)}
      />,
    );
    await userEvent.click(await screen.findByRole("button", { name: "Hinweis schließen" }));
    expect(dismiss).toHaveBeenCalledTimes(1);
    rerender(
      <EquipmentForm
        zones={[]}
        running={false}
        message={null}
        error={{ code: "access.not_signed_in", text: "x" }}
        onSend={vi.fn(async () => true)}
      />,
    );
    expect(screen.queryByRole("button", { name: "Hinweis schließen" })).toBeNull();
  });
});

const stored = (extra: Partial<EquipmentRow> = {}): EquipmentRow =>
  ({
    id: "e1",
    type: "Pot",
    name: "Blauer Topf",
    status: "active",
    manufacturer: "Beispiel GmbH",
    model: "Grow 100",
    productId: null,
    priceEur: 12.5,
    boughtAt: "2026-10-03",
    note: "Im Flur",
    lightZoneId: null,
    diameterCm: 12.5,
    heightCm: null,
    material: "Terrakotta",
    drainage: false,
    ...extra,
  }) as EquipmentRow;

describe("US-EQU-01 · issue 1961 the price reads and shows grouped numbers (Q-124, SG-FMT-02)", () => {
  it.each([
    ["1.500", 1500],
    ["1,5", 1.5],
    ["1.5", 1.5],
    ["1.234,50", 1234.5],
  ])("US-EQU-01 · issue 1961 a price typed as %j is sent as %j", async (typed, price) => {
    const onSend = renderForm();
    await userEvent.selectOptions(screen.getByLabelText("Art"), "Sensor");
    await userEvent.type(screen.getByLabelText("Name"), "Messgerät");
    await userEvent.type(screen.getByLabelText("Preis (optional)"), typed);
    await save();
    await waitFor(() => expect(onSend).toHaveBeenCalledTimes(1));
    expect(onSend.mock.calls[0]?.[0]).toMatchObject({ priceEur: price });
  });

  it("US-EQU-01 · issue 1961 the price field shows thousands grouped once it is left", async () => {
    renderForm();
    await userEvent.selectOptions(screen.getByLabelText("Art"), "Sensor");
    const price = screen.getByLabelText<HTMLInputElement>("Preis (optional)");
    await userEvent.type(price, "1500");
    await userEvent.tab();
    expect(price.value).toBe("1.500");
  });

  it("US-EQU-01 · issue 1961 a stored price of a thousand and more fills the field grouped", () => {
    expect(fieldsOfRow(stored({ priceEur: 1500.5 })).priceEur).toBe("1.500,5");
  });
});

describe("US-QS-32 · issue 1988 the form of a change (Q-102)", () => {
  it("US-QS-32 the stored record becomes the fields of the form: a decimal comma, an unknown value empty, the drainage as the select reads it", () => {
    expect(fieldsOfRow(stored())).toMatchObject({
      type: "Pot",
      name: "Blauer Topf",
      manufacturer: "Beispiel GmbH",
      model: "Grow 100",
      productId: "",
      priceEur: "12,5",
      boughtAt: "2026-10-03",
      note: "Im Flur",
      diameterCm: "12,5",
      heightCm: "",
      material: "Terrakotta",
      drainage: "no",
      status: "active",
    });
    expect(fieldsOfRow(stored({ drainage: null })).drainage).toBe("unknown");
    expect(fieldsOfRow(stored({ drainage: true })).drainage).toBe("yes");
  });

  it("US-QS-32 a consumable has no state: the field stays empty and the change sends none", () => {
    const fields = fieldsOfRow(stored({ type: "Substrate", status: null }));
    expect(fields.status).toBe("");
    expect(toChangeInput(fields)).not.toHaveProperty("status");
  });

  it("US-QS-32 a device sends the state of the form with the rest of the record", () => {
    const input = toChangeInput(fieldsOfRow(stored({ status: "defective" })));
    expect(input).toMatchObject({ type: "Pot", name: "Blauer Topf", status: "defective" });
  });

  it("US-QS-32 · P-08 the next step of an empty list opens the form with only the kind (and a lamp's zone) set", () => {
    expect(kindFill("Sensor")).toEqual({
      type: "Sensor",
      name: "",
      productId: null,
      priceEur: null,
    });
    expect(kindFill("Lamp", "z2")).toEqual({
      type: "Lamp",
      name: "",
      productId: null,
      priceEur: null,
      lightZoneId: "z2",
    });
    expect(kindFill("", undefined).type).toBe("");
  });

  it("US-QS-32 'Gerät bearbeiten' opens filled, the kind is locked with its hint, and a cleared optional field is sent as unknown", async () => {
    const onSend = vi.fn<(input: ChangeInput) => Promise<boolean>>(async () => true);
    render(
      <EquipmentForm
        zones={[]}
        edit={stored()}
        running={false}
        message={null}
        error={null}
        onSend={onSend}
      />,
    );
    expect(screen.getByRole("region", { name: "Gerät bearbeiten" })).toBeTruthy();
    const kind = screen.getByLabelText("Art") as HTMLSelectElement;
    expect([kind.value, kind.disabled]).toEqual(["Pot", true]);
    expect(screen.getByText(/Die Art lässt sich nicht ändern/)).toBeTruthy();
    expect((screen.getByLabelText("Zustand") as HTMLSelectElement).value).toBe("active");
    await userEvent.selectOptions(screen.getByLabelText("Zustand"), "retired");
    await userEvent.clear(screen.getByLabelText("Material (optional)"));
    await save();
    await waitFor(() => expect(onSend).toHaveBeenCalledTimes(1));
    const sent = onSend.mock.calls[0]?.[0];
    expect(sent).toMatchObject({ type: "Pot", status: "retired", material: null });
    expect(sent?.name).toBe("Blauer Topf");
  });
});
