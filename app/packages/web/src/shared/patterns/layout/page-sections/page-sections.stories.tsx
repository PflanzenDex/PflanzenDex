import type { Meta, StoryObj } from "@storybook/react-vite";
import { GroupedList, GroupedRow } from "@/shared/lists/grouped-list/grouped-list";
import { Section } from "@/shared/patterns/elements/section-label/section/section";
import { check, hasLayout, must } from "@/shared/testing/story-frame/story-play";
import { Button } from "@/shared/ui/button";
import { ControlRow } from "../control-row/control-row";
import { blocksOf, checkColumn, checkLine, checkRows } from "../distance.play";
import { Stack } from "../stack/stack";
import { TextPair } from "../text-pair/text-pair";
import { PageSections } from "./page-sections";

// Catalog of the page column (US-QS-15, SG-SHAPE-07, issue 3121): sections 24 px apart, as wide as the frame. The frame of the
// story stands for the 16 px page margin of the shell. The plays measure the distances in the browser.
const meta = {
  title: "layout/PageSections",
  component: PageSections,
  args: { children: null },
  decorators: [
    (Story) => (
      <div className="w-[360px] bg-background p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof PageSections>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: {
    children: ["Licht", "Wasser", "Umtopfen"].map((name) => (
      <p key={name} data-block className="m-0 rounded-card bg-card p-3">
        {name}
      </p>
    )),
  },
  play: ({ canvasElement }) => {
    const blocks = blocksOf(canvasElement);
    checkColumn(blocks, 24, "the sections");
    const column = must(blocks[0]?.parentElement, "the page column");
    const frame = must(column.parentElement, "the frame");
    if (!hasLayout(column)) return;
    const box = column.getBoundingClientRect();
    check(
      Math.round(box.left - frame.getBoundingClientRect().left) === 16,
      "the column adds no page margin of its own",
    );
    check(Math.round(box.width) === 360 - 2 * 16, "the column is as wide as the frame lets it be");
  },
};

/** A new page built from the parts only, without one class for a distance (issue 3121, first acceptance criterion). */
export const PageFromParts: Story = {
  args: {
    children: (
      <>
        <Section label="Pflege">
          <Stack>
            <TextPair>
              <p>Zuletzt gegossen</p>
              <p>vor 3 Tagen</p>
            </TextPair>
            <TextPair>
              <p>Zuletzt umgetopft</p>
              <p>im März</p>
            </TextPair>
            <ControlRow>
              <Button type="button">Gießen</Button>
              <Button type="button" variant="plain">
                Umtopfen
              </Button>
              <Button type="button" variant="plain">
                Vermessen
              </Button>
              <Button type="button" variant="plain">
                Behandeln
              </Button>
            </ControlRow>
          </Stack>
        </Section>
        <GroupedList label="Konto">
          <GroupedRow title="Profil" meta="Lena" />
          <GroupedRow title="Einstellungen" />
        </GroupedList>
      </>
    ),
  },
  play: ({ canvasElement }) => {
    const sections = Array.from(canvasElement.querySelectorAll("section"));
    checkColumn(sections, 24, "the sections");
    const heading = must(canvasElement.querySelector("h2"), "the heading");
    const stack = must(heading.nextElementSibling, "the content");
    checkColumn([heading, stack], 8, "the heading and the content");
    checkColumn(Array.from(stack.children), 12, "the parts of the stack");
    const pair = must(stack.firstElementChild, "the text pair");
    checkColumn(Array.from(pair.children), 4, "the lines of the text pair");
    const row = must(stack.lastElementChild, "the control row");
    checkRows(Array.from(row.children), 8, "the buttons");
  },
};

/** In a flex column of a set height the sections take all of it (`fill`). */
export const Filling: Story = {
  args: { fill: true, children: <p className="m-0 rounded-card bg-card p-3">Liste</p> },
  render: (args) => (
    <div className="flex h-[400px] flex-col">
      <PageSections {...args} />
    </div>
  ),
  play: ({ canvasElement }) => {
    const column = must(canvasElement.querySelector("p")?.parentElement, "the page column");
    if (!hasLayout(column)) return;
    check(
      Math.round(column.getBoundingClientRect().height) === 400,
      "the column takes the whole height",
    );
  },
};

/** A block before the page's content (`lead`): it ends one section distance, 24 px, before the content. */
export const Lead: Story = {
  args: {
    lead: true,
    children: <p className="m-0 rounded-card bg-card p-3">Hinweis des Rahmens</p>,
  },
  render: (args) => (
    <div className="flex flex-col">
      <PageSections {...args} />
      <p data-block className="m-0 rounded-card bg-card p-3">
        Inhalt der Seite
      </p>
    </div>
  ),
  play: ({ canvasElement }) => {
    const notice = must(canvasElement.querySelector("p"), "the lead block");
    const content = must(canvasElement.querySelector("[data-block]"), "the page content");
    checkColumn([notice, content], 24, "the notice and the content");
  },
};

/** Two panes side by side (`side`), 24 px apart and as tall as each other. */
export const Side: Story = {
  args: {
    side: true,
    children: ["Liste", "Einzelheiten der gewählten Art"].map((name) => (
      <p key={name} data-block className="m-0 rounded-card bg-card p-3">
        {name}
      </p>
    )),
  },
  play: ({ canvasElement }) => {
    const panes = blocksOf(canvasElement);
    checkLine(panes, 24, "the panes");
    const heights = panes.map((pane) => Math.round(pane.getBoundingClientRect().height));
    check(new Set(heights).size === 1, "the panes are as tall as each other");
  },
};
