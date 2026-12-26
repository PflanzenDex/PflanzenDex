import { Link, type LinkProps } from "react-router";
import { BRAND_HREF } from "@/shared/patterns/navigation/nav-item";
import { isPlainClick, useTabSwitch } from "@/shared/platform/routing/tab-stack/tab-stack";

/**
 * The brand link: it leads to "Heute" (SG-NAV-01) as the first entry of the history, not as one more entry on top of the page
 * that was open, so Back at "Heute" leaves the app (SG-NAV-05, US-QS-32). A modified click (a new tab) follows the link.
 */
export function HomeLink({ onClick, ...props }: Omit<LinkProps, "to">) {
  const switchTab = useTabSwitch();
  return (
    <Link
      {...props}
      to={BRAND_HREF}
      onClick={(event) => {
        onClick?.(event);
        if (event.defaultPrevented || !isPlainClick(event)) return;
        event.preventDefault();
        switchTab(BRAND_HREF);
      }}
    />
  );
}
