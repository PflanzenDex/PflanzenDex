import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";
import { AccountIdProvider } from "@/shared/data";
import { forgetRecentSearchesOf } from "@/shared/platform/browser/recent-searches/forget-recent-searches";
import { writeRecentSearches } from "@/shared/platform/browser/recent-searches/recent-searches";
import { checkFocusRings } from "@/shared/testing/focus-ring/focus-ring.play";
import { RecentSearches } from "./recent-searches";

// Catalog of the recent catalog searches under the empty search field (US-ENT-13, SG-SEARCH-04): five entries, one of them
// long, the remove control of each row, "Alle löschen" and the undo in place. Light and dark come from the theme toolbar.
const ACCOUNT = "story-recent-searches";
const LONG = "Philodendron hederaceum var. oxycardium aus dem Gewächshaus der Nachbarin";
const QUERIES = ["Monstera", LONG, "Einblatt", "Aloe vera", "Bogenhanf"];

const meta = {
  title: "lists/RecentSearches",
  component: RecentSearches,
  args: { shown: true, level: 2, onPick: () => undefined, field: { current: null } },
  beforeEach: () => {
    writeRecentSearches(ACCOUNT, QUERIES);
    return () => forgetRecentSearchesOf(ACCOUNT);
  },
  decorators: [
    (Story) => (
      <AccountIdProvider account={ACCOUNT}>
        <div className="w-[360px] bg-background p-4">
          <Story />
        </div>
      </AccountIdProvider>
    ),
  ],
} satisfies Meta<typeof RecentSearches>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: ({ canvasElement }) => checkFocusRings(canvasElement),
};

export const RemovedOne: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Suche „Einblatt“ löschen" }));
    await expect(canvas.getByText("„Einblatt“ gelöscht")).toBeVisible();
    await expect(canvas.getByRole("button", { name: /Rückgängig/ })).toBeVisible();
  },
};

export const RemovedAll: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Alle löschen" }));
    await expect(canvas.getByText("Alle gelöscht")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: /Rückgängig/ }));
    await expect(canvas.getByRole("button", { name: "Aloe vera" })).toBeVisible();
  },
};
