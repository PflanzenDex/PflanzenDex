import type { Meta, StoryObj } from "@storybook/react-vite";
import { check, hasLayout, must } from "@/shared/testing/story-frame/story-play";
import { blocksOf, checkColumn, checkPerLine, checkRows, spaceBelow } from "../distance.play";
import { TextPair } from "../text-pair/text-pair";
import { Columns } from "./columns";

// Catalog of the columns (US-QS-15, SG-SHAPE-07, issue 3121): one story for each kind. The columns follow the width of their
// box, so the wide stories take the tablet viewport and their plays read the width of the box: a check that opens a story in
// its own window (QG-U5) sees the arrangement of that width. The plays measure the columns and their distances in the browser.
const meta = {
  title: "layout/Columns",
  component: Columns,
  args: { kind: "fields", children: null },
  decorators: [
    (Story) => (
      <div className="w-full bg-background p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof Columns>;

export default meta;
type Story = StoryObj<typeof meta>;

const tablet = { viewport: { value: "tablet", isRotated: false } };

const parts = (names: string[]) =>
  names.map((name) => (
    <div key={name} data-block className="min-w-0 rounded-card bg-card p-3">
      {name}
    </div>
  ));

const four = parts(["Name", "Standort", "Lichtzone", "Höhe"]);

/** One column under each other on a phone. */
const stacked: NonNullable<Story["play"]> = ({ canvasElement }) =>
  checkColumn(blocksOf(canvasElement), 12, "the parts");

/** `count` parts to a line, 12 px apart both ways. */
const inColumns =
  (count: number): NonNullable<Story["play"]> =>
  ({ canvasElement }) => {
    const blocks = blocksOf(canvasElement);
    checkPerLine(blocks, count, "the parts");
    checkRows(blocks, 12, "the parts");
  };

const remPx = () => parseFloat(getComputedStyle(document.documentElement).fontSize);

/**
 * One part to a line in a box under `twoFrom` rem, two from there, and `most` from 48rem: the width of the grid decides,
 * not the window.
 */
const byBoxWidth =
  (twoFrom: 28 | 32, most: 2 | 3): NonNullable<Story["play"]> =>
  (context) => {
    const grid = must(blocksOf(context.canvasElement)[0]?.parentElement, "the grid");
    const width = grid.getBoundingClientRect().width;
    if (width < twoFrom * remPx()) return stacked(context);
    return inColumns(width < 48 * remPx() ? 2 : most)(context);
  };

export const Fields: Story = { args: { kind: "fields", children: four }, play: stacked };

export const FieldsWide: Story = {
  args: { kind: "fields", children: four },
  globals: tablet,
  play: byBoxWidth(28, 2),
};

export const Cards: Story = { args: { kind: "cards", children: four }, play: stacked };

export const CardsWide: Story = {
  args: { kind: "cards", children: four },
  globals: tablet,
  play: byBoxWidth(32, 3),
};

/** Two short fields, side by side on a phone too. */
export const Pair: Story = { args: { kind: "pair", children: four }, play: inColumns(2) };

export const Tiles: Story = { args: { kind: "tiles", children: four }, play: inColumns(2) };

/** A term left, its value right: 12 px between them and 4 px between the lines. */
export const Terms: Story = {
  args: {
    kind: "terms",
    as: "dl",
    children: [
      ["Art", "Monstera deliciosa"],
      ["Lichtzone", "2"],
      ["Gefangen am", "3. Mai 2026"],
    ].flatMap(([term, value]) => [
      <dt key={term} data-block className="text-muted-foreground">
        {term}
      </dt>,
      <dd key={value} data-block className="m-0">
        {value}
      </dd>,
    ]),
  },
  play: ({ canvasElement }) => {
    const blocks = blocksOf(canvasElement);
    checkPerLine(blocks, 2, "the terms and values");
    checkRows(blocks, 12, "the terms and values", 4);
  },
};

/** Small equal cells, six to a line on a phone, 8 px apart. */
export const Cells: Story = {
  args: {
    kind: "cells",
    as: "ol",
    label: "Wochen",
    children: Array.from({ length: 12 }, (_, index) => (
      <li key={index} data-block className="h-10 rounded border border-border text-center">
        {index + 1}
      </li>
    )),
  },
  play: ({ canvasElement }) => {
    const blocks = blocksOf(canvasElement);
    checkPerLine(blocks, 6, "the cells");
    checkRows(blocks, 8, "the cells");
    const list = must(canvasElement.querySelector("ol"), "the list");
    if (!hasLayout(list)) return;
    const first = must(blocks[0], "the first cell").getBoundingClientRect();
    check(
      Math.round(first.left - list.getBoundingClientRect().left) === 0,
      "the cells start at the left edge of the list",
    );
  },
};

const record = [
  ["Hersteller und Modell", "Beispiel GmbH Grow 100"],
  ["Lichtzone", "Zone 4"],
  ["Gekauft am", "3. Mai 2026"],
].map(([term, value]) => (
  <TextPair key={term}>
    <dt data-block className="text-muted-foreground">
      {term}
    </dt>
    <dd data-block className="m-0 text-base">
      {value}
    </dd>
  </TextPair>
));

/** A term and the value after it: under each other with 4 px in a narrow box, else 12 px beside it on its baseline. */
function checkFact(term: Element, value: Element, narrow: boolean): void {
  const left = term.getBoundingClientRect();
  const right = value.getBoundingClientRect();
  if (narrow) {
    check(spaceBelow(term, value) === 4, "a value stands 4 px under its term");
    check(Math.round(right.left - left.left) === 0, "a value starts where its term starts");
    return;
  }
  check(Math.round(right.left - left.right) === 12, "a value stands 12 px beside its term");
  check(left.top > right.top, "the smaller term sits lower, on the baseline of its value");
}

/** Term over value in a box under 24rem, two columns from 24rem; the pairs stand 12 px apart in both. */
const factsByBoxWidth: NonNullable<Story["play"]> = ({ canvasElement }) => {
  const blocks = blocksOf(canvasElement);
  const list = must(canvasElement.querySelector("dl"), "the list");
  if (!hasLayout(list)) return;
  const narrow = list.getBoundingClientRect().width < 24 * remPx();
  for (let index = 0; index < blocks.length; index += 2) {
    const term = must(blocks[index], "a term");
    const value = must(blocks[index + 1], "its value");
    checkFact(term, value, narrow);
    const next = blocks[index + (narrow ? 2 : 3)];
    if (next) check(spaceBelow(value, next) === 12, "the pairs stand 12 px apart");
  }
};

const facts: Story = {
  args: { kind: "facts", as: "dl", children: record },
  decorators: [
    (Story) => (
      <div className="text-sm">
        <Story />
      </div>
    ),
  ],
  play: factsByBoxWidth,
};

/** The facts of a record on a phone: each term above its value. */
export const Facts: Story = { ...facts };

/** The same facts in a wide box: the terms are the first column. */
export const FactsWide: Story = { ...facts, globals: tablet };
