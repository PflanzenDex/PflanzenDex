import type { Meta, StoryObj } from "@storybook/react-vite";
import { MobileNavBar } from "./mobile-nav-bar";
import { navItems } from "../../../shared/patterns/navigation/navigation/navigation";
import { items, withRouter } from "../../stories/shell/shell.fixtures";

// Catalog of the tab bar (TE-18): the five fixed tabs, shown below `lg` (US-QS-32), so the viewport stays on the phone preset (360 px).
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
// The pages "Prüfliste" and "Betreiber" are rows in "Konto": for an account with the role "Konto" is the current tab there (SG-NAV-01).
export const KontoOnRolePage: Story = {
  args: { items: navItems({ reviewer: true, operator: true }) },
  parameters: { path: "/review" },
};
// "Freunde" is still locked (US-ONB-05, SG-NAV-06): it keeps its place, with a lock mark and the note "Noch gesperrt" in its name.
export const LockedFriends: Story = {
  args: { items: navItems({ locks: { friends: "Noch gesperrt" } }) },
};
// The function group "social" is off for the account: "Freunde" keeps its place and says "Aus"; a tap leads to Konto (SG-NAV-01).
export const SocialOff: Story = { args: { items: navItems({ social: false }) } };
