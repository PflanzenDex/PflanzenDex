import type { Meta, StoryObj } from "@storybook/react-vite";
import { MobileNavBar } from "./mobile-nav-bar";
import { items, withRouter } from "../../stories/shell/shell.fixtures";

// Catalog of the tab bar (TE-18): the five fixed tabs, shown below `md`, so the viewport stays on the phone preset (360 px).
const meta = {
  title: "shared/MobileNavBar",
  component: MobileNavBar,
  decorators: [withRouter],
  args: { items },
} satisfies Meta<typeof MobileNavBar>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const ActiveInBar: Story = { parameters: { path: "/collection" } };
// The pages "Prüfliste" and "Betreiber" are rows in "Konto": "Konto" is the current tab there (SG-NAV-01).
export const KontoOnRolePage: Story = { parameters: { path: "/review" } };
// "Freunde" is off for the account (the function group "social"): the other four keep their place.
export const FewDestinations: Story = {
  args: { items: items.filter((item) => item.label !== "Freunde") },
};
