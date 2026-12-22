import type { Meta, StoryObj } from "@storybook/react-vite";
import { check, hasLayout, must } from "@/shared/testing/story-frame/story-play";
import { Button } from "@/shared/ui/button";
import { blocksOf, checkColumn, checkLine, checkRows } from "../distance.play";
import { ControlRow } from "./control-row";

// Catalog of the control row (US-QS-15, SG-SHAPE-07, issue 3121): buttons or chips that wrap, 8 px apart beside each other
// and between their lines. The play measures the distances in the browser.
const meta = {
  title: "layout/ControlRow",
  component: ControlRow,
  args: { children: null },
  decorators: [
    (Story) => (
      <div className="w-[360px] bg-background p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof ControlRow>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Wrapping: Story = {
  args: {
    children: ["Küche", "Wohnzimmer", "Schlafzimmer", "Badezimmer", "Arbeitszimmer"].map((room) => (
      <Button key={room} data-block type="button" variant="plain">
        {room}
      </Button>
    )),
  },
  play: ({ canvasElement }) => checkRows(blocksOf(canvasElement), 8, "the rooms"),
};

const buttons = (names: string[]) =>
  names.map((name) => (
    <Button key={name} data-block type="button" variant="plain">
      {name}
    </Button>
  ));

/** The free space left of the first and right of the last block of a row, in px. */
function ends(canvas: HTMLElement): { left: number; right: number; laidOut: boolean } {
  const blocks = blocksOf(canvas);
  const first = must(blocks[0], "the first block");
  const row = must(first.parentElement, "the row").getBoundingClientRect();
  const last = must(blocks[blocks.length - 1], "the last block").getBoundingClientRect();
  return {
    left: Math.round(first.getBoundingClientRect().left - row.left),
    right: Math.round(row.right - last.right),
    laidOut: hasLayout(first),
  };
}

/** A list of chips with a name, without a margin, padding or marker of the browser. */
export const List: Story = {
  args: {
    as: "ul",
    label: "Räume",
    children: ["Küche", "Bad"].map((room) => (
      <li key={room} data-block className="rounded-full bg-card px-3 py-1">
        {room}
      </li>
    )),
  },
  play: ({ canvasElement }) => {
    checkLine(blocksOf(canvasElement), 8, "the rooms");
    const { left, laidOut } = ends(canvasElement);
    if (laidOut) check(left === 0, "the chips start at the left edge of the list");
  },
};

/** A text and its button stay on one line (`nowrap`); the text takes the lines it needs. */
export const NoWrap: Story = {
  args: {
    nowrap: true,
    children: (
      <>
        <span data-block className="min-w-0">
          Winterruhe vom 1. November bis zum 28. Februar für alle Kakteen im Treppenhaus
        </span>
        <Button data-block type="button" variant="plain" className="shrink-0">
          Löschen
        </Button>
      </>
    ),
  },
  play: ({ canvasElement }) => checkLine(blocksOf(canvasElement), 8, "the text and its button"),
};

/** On a phone the buttons stand under each other at full width (`stack`). */
export const Stacked: Story = {
  args: { stack: true, children: buttons(["Speichern", "Abbrechen"]) },
  play: ({ canvasElement }) => {
    checkColumn(blocksOf(canvasElement), 8, "the buttons");
    const { left, right, laidOut } = ends(canvasElement);
    if (laidOut) check(left === 0 && right === 0, "the buttons take the whole width");
  },
};

/** The title left, the action right (`justify="split"`). */
export const Split: Story = {
  args: { justify: "split", children: buttons(["Zurück", "Weiter"]) },
  play: ({ canvasElement }) => {
    const { left, right, laidOut } = ends(canvasElement);
    if (laidOut) check(left === 0 && right === 0, "the two stand at the two ends");
  },
};

export const Centred: Story = {
  args: { justify: "center", children: buttons(["Gießen", "Umtopfen"]) },
  play: ({ canvasElement }) => {
    checkLine(blocksOf(canvasElement), 8, "the buttons");
    const { left, right, laidOut } = ends(canvasElement);
    if (laidOut) check(left > 0 && Math.abs(left - right) <= 1, "the buttons stand in the middle");
  },
};

export const End: Story = {
  args: { justify: "end", children: buttons(["Abbrechen", "Speichern"]) },
  play: ({ canvasElement }) => {
    checkLine(blocksOf(canvasElement), 8, "the buttons");
    const { left, right, laidOut } = ends(canvasElement);
    if (laidOut) check(left > 0 && right === 0, "the buttons stand at the end");
  },
};

const uneven = (
  <>
    <div data-block className="h-24 w-24 rounded-card bg-card" />
    <p data-block className="m-0">
      vor 3 Tagen
    </p>
  </>
);

/** The `edge` of both blocks of a row, rounded: one value means they are level. */
function edges(canvas: HTMLElement, edge: "top" | "bottom"): number {
  const values = blocksOf(canvas).map((block) => Math.round(block.getBoundingClientRect()[edge]));
  return new Set(values).size;
}

export const Tops: Story = {
  args: { align: "top", children: uneven },
  play: ({ canvasElement }) => check(edges(canvasElement, "top") === 1, "the tops are level"),
};

export const Bottoms: Story = {
  args: { align: "bottom", children: uneven },
  play: ({ canvasElement }) => check(edges(canvasElement, "bottom") === 1, "the bottoms are level"),
};

/** A large and a small text on one baseline. */
export const Baselines: Story = {
  args: {
    align: "baseline",
    children: (
      <>
        <span data-block className="text-2xl">
          12
        </span>
        <span data-block className="text-sm">
          Arten
        </span>
      </>
    ),
  },
  play: ({ canvasElement }) => checkLine(blocksOf(canvasElement), 8, "the count and its word"),
};
