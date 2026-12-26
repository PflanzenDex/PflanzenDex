import type { Meta, StoryObj } from "@storybook/react-vite";
import type { SpecimenCard } from "@pflanzendex/core";
import { useUndo } from "@/shared/feedback/undo-row/use-undo";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import { liveText } from "@/shared/testing/story-frame/sheet-play";
import { withRouter } from "@/shared/testing/story-frame/story-frame";
import { check, must, waitUntil } from "@/shared/testing/story-frame/story-play";
import { Button } from "@/shared/ui/button";
import { cn } from "@/shared/lib/utils";
import { QuickActions } from "./quick-actions";

// The undo of "Gießen" on the page of a plant (US-QS-15, US-QS-32, SG-SHEET-08, issue 3069): the same button reads "Rückgängig"
// in its own place, the focus stays on it, the row does not move and no line appears under it. The slot is `monitoring`'s
// `WaterAction` without its write (`collection` does not know that module): the same `useUndo` and the same two stacked labels.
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

/** "Gießen" of the monitoring module without its write: a tap holds the result, the button turns into "Rückgängig". */
function Water(props: { card: SpecimenCard }) {
  const undo = useUndo<string>();
  const held = undo.held.length > 0;
  const { id, name } = props.card;
  return (
    <Button
      type="button"
      variant="tinted"
      aria-label={held ? `Rückgängig: ${name}` : `Gießen: ${name}`}
      onClick={() => {
        if (held) undo.release(id);
        else
          undo.hold(
            [{ key: id, group: id, item: id, index: 0, undoable: true }],
            "Gegossen heute. Rückgängig möglich.",
          );
      }}
    >
      <span className="grid justify-items-center">
        {["Gießen", "Rückgängig"].map((label, index) => {
          const shown = held === (index === 1);
          return (
            <span
              key={label}
              className={cn("col-start-1 row-start-1", !shown && "invisible")}
              aria-hidden={!shown || undefined}
            >
              {label}
            </span>
          );
        })}
      </span>
    </Button>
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

const widths = (row: HTMLElement) =>
  Array.from(row.querySelectorAll("button"), (b) => b.getBoundingClientRect().width);

// The undo stands where "Gießen" stood; the focus stays on it, the row keeps its places and widths, and nothing appears below.
export const UndoInPlace: Story = {
  render: () => <Page />,
  play: async ({ canvasElement }) => {
    calls = 0;
    const row = must(
      canvasElement.querySelector<HTMLElement>('[role="group"][aria-label="Schnellaktionen"]'),
      "the row of the quick actions",
    );
    const water = button(row, "Gießen: Aloe");
    const before = water.getBoundingClientRect().top;
    const sizes = widths(row);
    water.focus();
    water.click();
    await waitUntil(
      () => water.getAttribute("aria-label") === "Rückgängig: Aloe",
      "Gießen turns into Rückgängig",
    );
    check(document.activeElement === water, "the focus stays on the button");
    await waitUntil(
      () => liveText() === "Gegossen heute. Rückgängig möglich.",
      "the result is announced once",
    );
    check(water.getBoundingClientRect().top === before, "the button did not move");
    check(widths(row).join() === sizes.join(), "no button changes its width");
    check(row.nextElementSibling?.childNodes.length === 0, "no line appears under the row");
    water.click();
    await waitUntil(
      () => water.getAttribute("aria-label") === "Gießen: Aloe",
      "the undo turns it back into Gießen",
    );
    check(document.activeElement === water, "the focus stays on the button after the undo");
    button(row, "Messen: Aloe").click();
    check(calls === 1, "Messen calls its handler");
  },
};
