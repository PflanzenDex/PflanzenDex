import type { Meta, StoryObj } from "@storybook/react-vite";
import { items, withRouter } from "../../stories/shell/shell.fixtures";
import { navItems } from "../../../shared/patterns/navigation/navigation/navigation";
import { SideNav } from "./side-nav";

// Catalog of the side navigation (TE-18): rail from `md`, sidebar from `xl`, both with the five tabs; `show` forces a form visible at the phone width.
const meta = {
  title: "shared/SideNav",
  component: SideNav,
  decorators: [withRouter],
  args: { items },
} satisfies Meta<typeof SideNav>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Rail: Story = { args: { show: "rail" } };
export const RailActiveItem: Story = {
  args: { show: "rail" },
  parameters: { path: "/collection" },
};
export const Sidebar: Story = { args: { show: "sidebar" } };
export const SidebarActiveItem: Story = {
  args: { show: "sidebar" },
  parameters: { path: "/collection" },
};
// "Prüfliste" and "Betreiber" are rows in "Konto", no entries: "Konto" is the current one on their pages (SG-NAV-01).
export const SidebarKontoOnRolePage: Story = {
  args: { show: "sidebar", items: navItems({ reviewer: true, operator: true }) },
  parameters: { path: "/review" },
};
export const Tablet: Story = { globals: { viewport: { value: "tablet", isRotated: false } } };

// A destination that is not open yet carries its text mark: "Freunde" next to "Noch gesperrt" keeps its label whole
// (US-QS-15, issue 1576). The real destinations, so the label is the one of the app.
const locked = navItems({ locks: { friends: "Noch gesperrt" } });
export const RailLockedMark: Story = { args: { show: "rail", items: locked } };
export const SidebarLockedMark: Story = { args: { show: "sidebar", items: locked } };

// The function group "social" is off: "Freunde" keeps its place and says "Aus" (SG-NAV-01); the hairline stays before "Konto".
const socialOff = navItems({ social: false });
export const RailSocialOff: Story = { args: { show: "rail", items: socialOff } };
export const SidebarSocialOff: Story = { args: { show: "sidebar", items: socialOff } };
