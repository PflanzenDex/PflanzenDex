import type { Meta, StoryObj } from "@storybook/react-vite";
import { PageHeader } from "@/shared/patterns/navigation/page-header/page-header";
import { check, hasLayout, must } from "@/shared/testing/story-frame/story-play";
import { checkColumn, spaceBelow } from "../distance.play";
import { TitledSections } from "./titled-sections";

// Catalog of the page column under a title with a line (US-QS-15, SG-SHAPE-07, issue 3121): title and line 8 px apart, the
// sections 24 px below them and 24 px apart. The plays measure the distances in the browser.
const meta = {
  title: "layout/TitledSections",
  component: TitledSections,
  args: { header: null, children: null },
  decorators: [
    (Story) => (
      <div className="flex w-[360px] flex-col bg-background p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof TitledSections>;

export default meta;
type Story = StoryObj<typeof meta>;

const sections = ["Jetzt dran", "Weitere Aufgaben"].map((name) => (
  <section key={name} data-block className="rounded-card bg-card p-3">
    {name}
  </section>
));

/** The column of the play: its header, what stands below it, and the box of the sections. */
function partsOf(canvasElement: HTMLElement) {
  const box = must(canvasElement.querySelector("section")?.parentElement, "the sections");
  const wrapper = must(box.parentElement, "the box of the sections");
  const column = must(wrapper.parentElement, "the column");
  return { column, wrapper, children: Array.from(column.children) };
}

export const Default: Story = {
  args: {
    header: <PageHeader large title="Heute" sticky={false} />,
    line: <p className="m-0 text-sm text-muted-foreground">3 Aufgaben offen</p>,
    children: sections,
  },
  play: ({ canvasElement }) => {
    const { children, wrapper } = partsOf(canvasElement);
    const [header, line] = [must(children[0], "the title"), must(children[1], "the line")];
    const first = must(wrapper.querySelector("section"), "the first section");
    checkColumn([header, line], 8, "the title and its line");
    if (hasLayout(line)) check(spaceBelow(line, first) === 24, "the sections stand 24 px below");
    checkColumn(Array.from(canvasElement.querySelectorAll("section")), 24, "the sections");
  },
};

/** A day without a line keeps the 24 px below the title. */
export const NoLine: Story = {
  args: { header: <PageHeader large title="Heute" sticky={false} />, children: sections },
  play: ({ canvasElement }) => {
    const { children, wrapper } = partsOf(canvasElement);
    const header = must(children[0], "the title");
    const first = must(wrapper.querySelector("section"), "the first section");
    if (hasLayout(first)) check(spaceBelow(header, first) === 24, "24 px below the title");
  },
};
