import type { Meta, StoryObj } from "@storybook/react-vite";
import { withText200 } from "@/shared/testing/story-frame/story-frame";
import { check, hasLayout, must, waitUntil } from "@/shared/testing/story-frame/story-play";
import { ARGS, group, inFrame, plants, regionOf, sectionsOf } from "./grouped-sections.parts";
import { GroupSections } from "./grouped-sections";

// The scrolling of the grouped sections (US-QS-15, SG-LIST-06): the sticky heading and a long heading at 200 % text. The plays
// measure the layout in the browser; without one (jsdom) their measures pass, and the conformance run judges them.
const meta = {
  title: "lists/GroupedSectionsScrolling",
  component: GroupSections<string>,
  decorators: [inFrame],
  args: ARGS,
} satisfies Meta<typeof GroupSections<string>>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A section's top edge minus the top edge of the region: 0 when the section stands at the top. */
const offsetOf = (section: Element, region: Element) =>
  section.getBoundingClientRect().top - region.getBoundingClientRect().top;

/**
 * A sticky heading sticks at the top of the region's content box, inside its padding (the frame pads 1 rem): its offset is
 * measured from there, not from the border edge (measured in the storybook run, issue 2777).
 */
const stuckOffset = (heading: Element, region: Element) =>
  heading.getBoundingClientRect().top -
  (region.getBoundingClientRect().top + (parseFloat(getComputedStyle(region).paddingTop) || 0));

// The heading of the group that passes sticks under the top of the region, on an opaque surface, and the next heading
// pushes it out; at 200 % text a heading that covers too much of the region stays in the flow (the last story).
export const StickyHeading: Story = {
  play: async ({ canvasElement }) => {
    const region = regionOf(canvasElement);
    const measured = hasLayout(region);
    const second = must(sectionsOf(canvasElement)[1], "the second group");
    const heading = must(second.querySelector<HTMLElement>("[data-group-heading]"), "its heading");
    // The middle of the second section: its heading must stand at the top of the region while its rows pass.
    region.scrollTop += offsetOf(second, region) + 60;
    await waitUntil(
      () => !measured || Math.abs(stuckOffset(heading, region)) < 2,
      "the heading sticks to the top of the region",
    );
    const style = getComputedStyle(heading);
    check(!measured || style.position === "sticky", `the heading is ${style.position}`);
    // A computed colour reads "rgb(r, g, b)" or with a fourth number for the alpha: 0 means the rows show through.
    const [, , , alpha] = style.backgroundColor.match(/[\d.]+/g) ?? [];
    const clear = style.backgroundColor === "transparent" || alpha === "0";
    check(!measured || !clear, "the sticky heading is transparent, rows show through");
  },
};

const LONG = "Wohnzimmer am Nordfenster neben der Heizung und dem Bücherregal";

// At 200 % text a long heading wraps. It covers at most a third of the region; where it would cover more it is no longer sticky
// (WCAG 1.4.4, 2.4.11), and the play checks that the switch and the position agree.
export const LongHeadingAt200: Story = {
  decorators: [withText200],
  args: {
    groups: [group("a", LONG, plants("Efeu", 6)), group("b", "Küche", plants("Basilikum", 6))],
  },
  play: async ({ canvasElement }) => {
    const region = regionOf(canvasElement);
    const measured = hasLayout(region);
    const size = () => parseFloat(getComputedStyle(document.documentElement).fontSize);
    await waitUntil(() => !measured || size() >= 31, "the text is 200 %");
    const box = must(canvasElement.querySelector<HTMLElement>("[data-sticky]"), "the sections");
    const heading = must(
      canvasElement.querySelector<HTMLElement>("[data-group-heading]"),
      "a heading",
    );
    const covers = () => heading.offsetHeight * 3 > region.clientHeight;
    const off = () => box.dataset["sticky"] === "off";
    // The switch is measured by a ResizeObserver after the text size applies, so it can lag the layout by a frame or more on a busy
    // machine: the play waits until the switch agrees with what the layout shows, and fails, naming it, when it never does.
    await waitUntil(
      () => !measured || covers() === off(),
      "the switch turns off exactly where a heading covers over a third of the region",
    );
    const sticky = getComputedStyle(heading).position === "sticky";
    check(
      !measured || !(covers() && sticky),
      "a heading that covers over a third of the region sticks",
    );
    check(!measured || covers() || sticky, "a heading that leaves room does not stick");
    check(heading.scrollWidth <= heading.clientWidth + 1, "the heading is cut at 200 % text");
  },
};
