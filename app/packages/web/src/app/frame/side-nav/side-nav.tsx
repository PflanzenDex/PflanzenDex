import { Fragment } from "react";
import { Leaf } from "lucide-react";
import { cn } from "@/shared/lib/utils";
import { texts } from "@/shared/lib/text-rules/texts";
import { PaneRegion } from "@/shared/patterns/responsive/layer-sheet/layer-host/layer-pane/pane-region/pane-region";
import { DISPLAY_NAME, type NavItem } from "../../../shared/patterns/navigation/nav-item";
import { BRAND_LINK_LABEL, PATHS } from "../../../shared/patterns/navigation/navigation/navigation";
import { NavNote, ShortcutKeyNote } from "../../../shared/patterns/navigation/nav-note/nav-note";
import { ReselectLink } from "../../../shared/patterns/navigation/navigation/reselect-link/reselect-link";
import { useShortcuts } from "@/shared/platform/device/keyboard/shortcut-provider/shortcut-provider";
import { navigationHint } from "../app-shell/shortcut-targets";
import { HomeLink } from "../home-link/home-link";
import table from "./side-nav.de.json";
import { MetaLine } from "@/shared/patterns/layout/meta-line/meta-line";
import { Stack } from "@/shared/patterns/layout/stack/stack";

const t = texts(table);

/** One entry of the sidebar; a hairline stands before "Konto" (found by its address), whichever destinations come before it. */
function SidebarLink({ item }: { item: NavItem }) {
  const { hint } = useShortcuts();
  const key = navigationHint(hint, item.href);
  return (
    <Fragment>
      {item.href === PATHS.account ? <hr className="shrink-0 border-border" /> : null}
      <ReselectLink
        item={item}
        aria-keyshortcuts={key?.aria}
        className={({ isActive }) =>
          cn(
            "grid min-h-[44px] shrink-0 items-center rounded-control border border-transparent px-3 text-base font-semibold [&_svg]:size-[22px] [&_svg]:shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            isActive
              ? "bg-accent text-accent-foreground forced-colors:border-[color:Highlight]"
              : "text-muted-foreground hover:bg-muted",
          )
        }
      >
        {/* One row across the link, so the key and the note stay at its end and wrap below the label when they do not fit. */}
        <MetaLine>
          <span className="inline-flex items-center gap-2">
            {item.icon}
            <span className="whitespace-nowrap">{item.label}</span>
          </span>
          <ShortcutKeyNote hint={key} inline />
          <NavNote text={item.note} inline />
        </MetaLine>
      </ReselectLink>
    </Fragment>
  );
}

/**
 * Labelled sidebar from `lg` (1024 px, US-QS-32, US-QS-14, ADR 0011 decision 6, DS-25): 248 px wide, product name on top,
 * the five destinations of the tab bar from the one `items` list (DS-44, SG-NAV-01). The active item has the accent fill, a semibold label and
 * `aria-current`; in forced colours it also gets a border (DS-19, DS-37). Below 1024 px the tab bar is the navigation;
 * there is no rail between the two (HIG: a sidebar in the regular width, a tab bar in the compact width).
 */
function NavSidebar({ items, className }: { items: NavItem[]; className?: string }) {
  return (
    <nav
      aria-label={t("sidebar")}
      data-side-nav="sidebar"
      className={cn(
        "sticky top-0 hidden h-dvh w-[248px] shrink-0 flex-col overflow-hidden border-r border-border bg-card px-3 pt-3 lg:flex",
        className,
      )}
    >
      <Stack fill>
        <HomeLink
          aria-label={BRAND_LINK_LABEL}
          className="flex min-h-[44px] shrink-0 items-center rounded-control px-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span className="inline-flex items-center gap-2">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-control bg-primary text-primary-foreground">
              <Leaf aria-hidden="true" className="size-5" />
            </span>
            <span className="text-xl font-semibold">{DISPLAY_NAME}</span>
          </span>
        </HomeLink>
        <PaneRegion className="min-h-0 flex-1 scroll-py-3 pb-3">
          <Stack dense>
            {items.map((item) => (
              <SidebarLink key={item.href} item={item} />
            ))}
          </Stack>
        </PaneRegion>
      </Stack>
    </nav>
  );
}

/**
 * Side navigation (US-QS-32, US-QS-14, ADR 0011 decision 6, DS-25): the labelled sidebar from `lg`, rendered from the
 * one `items` list (DS-44); below `lg` the tab bar (`MobileNavBar`) is the navigation and there is no rail. `show`
 * forces the sidebar visible at any width; stories and tests use it, the app keeps "auto".
 */
export function SideNav({ items, show = "auto" }: { items: NavItem[]; show?: "auto" | "sidebar" }) {
  return <NavSidebar items={items} className={show === "sidebar" ? "flex" : ""} />;
}
