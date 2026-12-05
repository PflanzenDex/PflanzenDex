import { useContext, useRef } from "react";
import { createPortal } from "react-dom";
import type { Meta, StoryObj } from "@storybook/react-vite";
import type { SpecimenCard } from "@pflanzendex/core";
import { UndoRow } from "@/shared/feedback/undo-row/undo-row";
import { useReturnFocus, useUndo } from "@/shared/feedback/undo-row/use-undo";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import { liveText } from "@/shared/testing/story-frame/sheet-play";
import { withRouter } from "@/shared/testing/story-frame/story-frame";
import { check, must, waitUntil } from "@/shared/testing/story-frame/story-play";
import { Button } from "@/shared/ui/button";
import { ResultHost } from "../../plant-layer.slot";
import { QuickActions } from "./quick-actions";

// The result of "Gießen" on the page of a plant (US-QS-15, US-QS-32, issue 2536, SG-SHEET-08): the line under the quick actions
// says "Gegossen heute · Rückgängig", the focus stays on "Gießen", the row does not move. The slot is `monitoring`'s `WaterAction`
// without its write (`collection` does not know that module): the same `useUndo`, `UndoRow` with `keepFocus`, `useReturnFocus`.
const meta = {
  title: "collection/PlantLayer/QuickActions",
  component: Page,
  decorators: [withRouter],
} satisfies Meta<typeof Page>;

export default meta;
type Story = StoryObj<typeof meta>;

const CARD: SpecimenCard = {
  id: "e1",
  name: "Aloe",
  speciesId: "a1",
  marker: null,
  speciesName: "Aloe vera",
  status: "plant",
  location: "Regal Süd",
  lightZone: "Zone 3",
  lightZoneSource: "location",
  lightNeedUnknown: false,
  caughtAt: "2026-09-01",
  photo: null,
  lastMeasurement: null,
  treatment: null,
  provenance: null,
  moreTreatments: 0,
};

/** "Gießen" of the monitoring module without its write: a tap holds the result with its undo, drawn into the line under the row. */
function Water(props: { card: SpecimenCard }) {
  const host = useContext(ResultHost);
  const undo = useUndo<string>();
  const button = useRef<HTMLButtonElement>(null);
  const held = undo.held.length > 0;
  useReturnFocus(held, button);
  const { id, name } = props.card;
  return (
    <>
      <Button
        ref={button}
        type="button"
        variant="tinted"
        aria-label={`Gießen: ${name}`}
        onClick={() =>
          undo.hold([{ key: id, group: id, item: id, index: 0, undoable: true }], "Gegossen heute")
        }
      >
        Gießen
      </Button>
      {held && host
        ? createPortal(
            <UndoRow
              result="Gegossen heute"
              subject={name}
              keepFocus
              compact
              onUndo={() => undo.release(id)}
            />,
            host,
          )
        : null}
    </>
  );
}

let calls = 0; // the handlers of the page only count a call: they open no form here

function onlyCount(): void {
  calls += 1;
}

/** The quick actions of a plant at the top of its page, with the "Gießen" slot of `monitoring`. */
function Page() {
  return (
    <AnnouncerProvider>
      <QuickActions
        card={CARD}
        onMeasure={onlyCount}
        onPhoto={onlyCount}
        water={<Water card={CARD} />}
      />
    </AnnouncerProvider>
  );
}

const button = (scope: ParentNode, name: string) =>
  must(
    Array.from(scope.querySelectorAll<HTMLButtonElement>("button")).find(
      (b) => b.getAttribute("aria-label") === name || b.textContent?.trim() === name,
    ),
    `the button "${name}"`,
  );

// The result and its undo show under the row of the quick actions; the focus stays on "Gießen", and the row keeps its place.
export const ResultBelowRow: Story = {
  render: () => <Page />,
  play: async ({ canvasElement }) => {
    calls = 0;
    const row = must(
      canvasElement.querySelector<HTMLElement>('[role="group"][aria-label="Schnellaktionen"]'),
      "the row of the quick actions",
    );
    const water = button(row, "Gießen: Aloe");
    const before = water.getBoundingClientRect().top;
    water.focus();
    water.click();
    const line = must(row.nextElementSibling, "the line under the row");
    await waitUntil(
      () => line.textContent === "Gegossen heute · Rückgängig",
      "the result and its undo show under the row",
    );
    check(document.activeElement === water, "the focus stays on Gießen");
    await waitUntil(() => liveText() === "Gegossen heute", "the result is announced once");
    check(water.getBoundingClientRect().top === before, "Gießen did not move");
    button(line, "Rückgängig: Aloe").click();
    await waitUntil(() => line.childNodes.length === 0, "the undo takes the result away");
    check(document.activeElement === water, "the focus is on Gießen after the undo");
    button(row, "Messen: Aloe").click();
    check(calls === 1, "Messen calls its handler");
  },
};
