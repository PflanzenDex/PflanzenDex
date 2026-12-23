// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { EquipmentRow } from "../../../equipment-api";
import { ItemCard } from "./item-card";

const lamp: EquipmentRow = {
  id: "l1",
  type: "Lamp",
  name: "Growbox",
  status: "active",
  manufacturer: "Beispiel GmbH",
  model: "Grow 100",
  productId: null,
  priceEur: null,
  boughtAt: null,
  note: "Steht am Fenster.",
  lightZoneId: null,
  powerW: null,
  luxStatement: null,
  inOperationSince: null,
  checkIntervalDays: null,
  lastCheckedOn: null,
  lifetimeValue: null,
  lifetimeSource: null,
  supply: null,
  agentLink: null,
  assignedSpecimenId: null,
  assignedLocationId: null,
  diameterCm: null,
  heightCm: null,
  material: null,
  drainage: null,
};

const actions = { busy: false, onSave: vi.fn(), onChecked: vi.fn() };

const card = (item: EquipmentRow = lamp) =>
  render(
    <ItemCard
      item={item}
      zone="Zone 4"
      maintenance={actions}
      supply={{ busy: false, onSupply: vi.fn(async () => true), onLink: vi.fn() }}
      sharing={{ busy: false, shared: new Map(), onShare: vi.fn() }}
    />,
  );

const classesOf = (el: Element | null | undefined) => el?.className.split(" ") ?? [];

afterEach(cleanup);

describe("US-QS-15 SG-LIST-12 SG-SHAPE-07 the facts of a device (issue 3073, W-11 to W-15)", () => {
  it("US-QS-15 the pairs stand 12 px apart and the term and its value 4 px, in the wide layout one grid row each", () => {
    const { container } = card();
    const list = container.querySelector("dl");
    // The part dissolves the wrapper of a pair in the wide layout: the card passes no class of its own.
    expect(classesOf(list)).toEqual(
      expect.arrayContaining(["gap-3", "items-baseline", "@min-[24rem]:[&>*]:contents"]),
    );
    const pairs = Array.from(list?.children ?? []);
    expect(pairs.length).toBeGreaterThan(1);
    for (const pair of pairs) {
      expect(pair.tagName).toBe("DIV");
      expect(classesOf(pair)).toEqual(expect.arrayContaining(["flex", "flex-col", "gap-1"]));
      expect(Array.from(pair.children, (c) => c.tagName)).toEqual(["DT", "DD"]);
    }
  });

  it("US-QS-15 the term is Subheadline in the secondary colour, the value Body (SG-TYPE-02)", () => {
    const { container } = card();
    expect(container.querySelector("dl")?.closest(".text-sm")).not.toBeNull();
    expect(classesOf(screen.getByText("Lichtzone"))).toContain("text-muted-foreground");
    expect(classesOf(screen.getByText("Zone 4"))).toContain("text-base");
  });

  it("US-QS-15 the blocks of the card are 12 px apart; a disclosure row takes no margin", () => {
    const { container } = card();
    // The list stands in the box of its columns, in the element that sets its text size.
    const column = container.querySelector("dl")?.closest(".text-sm")?.parentElement;
    expect(classesOf(column)).toContain("gap-3");
    const disclosure = screen.getByText("Betrieb und Wartung").closest("details");
    const note = screen.getByText("Steht am Fenster.");
    for (const block of [screen.getByText(/^Noch unbekannt:/), note, disclosure]) {
      expect(block?.parentElement).toBe(column);
      expect(classesOf(block).filter((c) => /^-?m[ty]-/.test(c))).toEqual([]);
    }
  });

  it("US-QS-15 SG-SHAPE-09 a card without any fact has no list that would add to the gap", () => {
    const { container } = card({
      ...lamp,
      type: "Substrate",
      manufacturer: null,
      model: null,
      status: null,
      supply: "available",
    });
    expect(container.querySelector("dl")).toBeNull();
  });
});
