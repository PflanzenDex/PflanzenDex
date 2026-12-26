import type { NavItem } from "../../../shared/patterns/navigation/nav-item";
import { navItems } from "../../../shared/patterns/navigation/navigation/navigation";

// Shared sample data for the shell stories (TE-18): the five tabs of the app, as the shell shows them (SG-NAV-01). Sample texts are German.
export const items: NavItem[] = navItems({});

export { withRouter } from "@/shared/testing/story-frame/story-frame";
