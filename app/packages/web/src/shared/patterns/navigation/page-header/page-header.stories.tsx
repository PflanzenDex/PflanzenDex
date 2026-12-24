import type { ReactNode } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { Plus } from "lucide-react";
import { Button } from "@/shared/ui/button";
import { checkFocusRings } from "@/shared/testing/focus-ring/focus-ring.play";
import { check, hasLayout, must, waitUntil } from "@/shared/testing/story-frame/story-play";
import { withRouter } from "@/shared/testing/story-frame/story-frame";
import { topBar } from "../nav-item";
import { AppBarSlotProvider, useAppBarSlot } from "./app-bar-slot/app-bar-slot";
import { PageHeader } from "./page-header";

// Catalog of the header of a sub-page (TE-18, DS-64): the chevron back, the one h1, at most one action.
const meta = {
  title: "shared/PageHeader",
  component: PageHeader,
  decorators: [withRouter],
  args: { title: "Tauschbörse" },
} satisfies Meta<typeof PageHeader>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = { args: { back: { label: "Zurück zu Freunde", to: "/friends" } } };
export const WithAction: Story = {
  args: {
    back: { label: "Zurück zu Freunde", to: "/friends" },
    action: (
      <Button type="button" variant="tinted">
        Geräte
      </Button>
    ),
  },
};
export const WithoutBack: Story = {};
/** The way back is the chevron and the title of its parent (SG-HEAD-04); the name stays "Zurück zur Sammlung". */
export const BackWithParentTitle: Story = {
  args: { back: { label: "Zurück zur Sammlung", to: "/collection" }, title: "Birkenfeige" },
};
/** A parent title that does not fit beside the chevron is not cut: the chevron stands alone, the name stays whole. */
export const BackWithLongParentTitle: Story = {
  args: {
    back: {
      label: "Zurück zu Eine sehr lange Überschrift der übergeordneten Seite",
      to: "/friends",
    },
    title: "Tauschbörse",
  },
};
export const SectionHeading: Story = { args: { heading: "h2", title: "Profil" } };
export const WithSubject: Story = {
  args: {
    back: { label: "Zurück zur Sammlung", to: "/collection" },
    title: "Messen",
    subject: "Adiantum raddianum – Frauenhaarfarn, ein Name in zwei Zeilen",
  },
};

/** The top bar of the shell in miniature: below `lg` the page header goes into it and claims it (US-QS-32, SG-HEAD-01). */
function TopBar(props: { children: ReactNode }) {
  const bar = useAppBarSlot();
  return (
    <>
      <header className={topBar}>
        <div
          data-app-bar-slot=""
          ref={bar?.setElement}
          className="flex min-h-[44px] min-w-0 flex-1 items-center"
        />
      </header>
      {props.children}
    </>
  );
}

/** Below `md` inside the shell: the title, the way back and up to two actions sit in the bar, the subject stays inline. */
export const InTopBar: Story = {
  args: {
    back: { label: "Zurück zu Freunde", to: "/friends" },
    title: "Tauschbörse",
    actions: [
      <Button key="a" type="button">
        Angebot anlegen
      </Button>,
      <Button key="b" type="button" variant="ghost">
        Mehr
      </Button>,
    ],
  },
  decorators: [
    (Story) => (
      <AppBarSlotProvider>
        <TopBar>
          <Story />
        </TopBar>
      </AppBarSlotProvider>
    ),
  ],
};

/** The same in the bar: a long parent title leaves the chevron alone, and the bar does not grow (SG-HEAD-04, SG-HEAD-01). */
export const InTopBarWithParentTitle: Story = {
  args: { back: { label: "Zurück zur Sammlung", to: "/collection" }, title: "Birkenfeige" },
  decorators: InTopBar.decorators ?? [],
};

/** A shadow that draws a ring outside the box of its element: no offset, no blur, a spread and not `inset`. */
const OUTWARD_RING = /\) 0px 0px 0px [1-9][\d.]*px(?! inset)/;

/** One filled control of the bar: what is painted, the bar left around it, the hit box and the focus ring (px). */
function expectBarControl(control: HTMLElement, bar: DOMRect): void {
  const name = `"${control.getAttribute("aria-label") ?? control.textContent}"`;
  const box = control.getBoundingClientRect();
  const style = getComputedStyle(control);
  const top = box.top + parseFloat(style.borderTopWidth);
  const bottom = box.bottom - parseFloat(style.borderBottomWidth);
  check(
    style.backgroundClip === "padding-box" && Math.abs(bottom - top - 36) < 0.5,
    `${name} is painted ${style.backgroundClip === "padding-box" ? bottom - top : box.height} px high, not 36`,
  );
  // The lowest pixel of the bar is its hairline.
  check(
    top - bar.top >= 3.5 && bar.bottom - 1 - bottom >= 3.5,
    `${name} leaves less than 4 px of bar`,
  );
  check(box.height >= 43.5 && box.width >= 43.5, `${name} has a hit box under 44 x 44 px`);
  for (const y of [box.top + 1, box.bottom - 1])
    check(
      control.contains(document.elementFromPoint(box.left + box.width / 2, y)),
      `a press at y ${y} misses ${name}`,
    );
  control.focus();
  const ring = getComputedStyle(control).boxShadow;
  check(!OUTWARD_RING.test(ring), `the focus ring of ${name} leaves its box, off the screen`);
  control.blur();
}

async function expectBarShape(canvas: HTMLElement): Promise<void> {
  if (!hasLayout(canvas)) return;
  const found = () =>
    Array.from(canvas.querySelectorAll<HTMLElement>("[data-app-bar-slot] button"));
  await waitUntil(() => found().length === 2, "the two actions in the top bar");
  const bar = must(canvas.querySelector("header"), "the top bar").getBoundingClientRect();
  check(Math.abs(bar.height - 45) < 0.5, `the bar is ${bar.height} px high, not 45`);
  for (const control of found()) expectBarControl(control, bar);
  const [left, right] = found();
  check(
    must(left, "a control").getBoundingClientRect().right <=
      must(right, "a control").getBoundingClientRect().left,
    "the hit areas of the neighbours overlap",
  );
  await checkFocusRings(canvas, "[data-app-bar-slot] button");
}

/**
 * Filled controls in the top bar (US-QS-15, SG-BTN-07, issue 3077): painted 36 px high with 4 px of bar above and below,
 * while the hit area stays 44 x 44 px; the play measures it (the browser run judges, jsdom has no layout).
 */
export const FilledInTopBar: Story = {
  name: "US-QS-15 · filled controls in the top bar: 36 px painted, 44 px hit area",
  args: {
    title: "Sammlung",
    actions: [
      <Button key="a" type="button" variant="tinted">
        Ansicht
      </Button>,
      <Button key="b" type="button" size="icon" aria-label="Neue Pflanze">
        <Plus aria-hidden="true" className="size-5" />
      </Button>,
    ],
  },
  decorators: InTopBar.decorators ?? [],
  play: ({ canvasElement }) => expectBarShape(canvasElement),
};
