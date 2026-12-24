import { Link } from "react-router";
import { Button } from "@/shared/ui/button";
import { cn } from "@/shared/lib/utils";
import type { EmptyStateAction } from "../empty-state";

export type EmptySectionProps = {
  /** The one line that says why the place is empty (SG-STATE-01). It is the only text of the section. */
  text: string;
  /** The next step as a tinted button (SG-BTN-01); a plain link with an `href`, a router link (no reload) with a `to`. Left out when the section has none. */
  action?: EmptyStateAction;
  /**
   * The action is filled: the section is the one content of a list view and its step is the view's add action, which the
   * bar does not show while the list is empty (SG-LIST-02).
   */
  filled?: boolean;
  className?: string;
};

/**
 * Empty section inside a tab, a sheet or a page (US-QS-32, SG-STATE-01, owner answer Q12): one muted line and at most one
 * tinted action (filled for the add action of a list view, `filled`). No frame, no shadow, no illustration and no heading,
 * because the tab, sheet or page already has one.
 */
export function EmptySection({ text, action, filled, className }: EmptySectionProps) {
  return (
    <div className={cn("flex min-w-0 flex-col items-start gap-3", className)}>
      <p className="max-w-prose break-words text-sm text-muted-foreground">{text}</p>
      {action ? <Action action={action} variant={filled ? "default" : "tinted"} /> : null}
    </div>
  );
}

function Action({ action, variant }: { action: EmptyStateAction; variant: "default" | "tinted" }) {
  if (action.href !== undefined)
    return (
      <Button asChild variant={variant}>
        <a href={action.href}>{action.label}</a>
      </Button>
    );
  if (action.to !== undefined)
    return (
      <Button asChild variant={variant}>
        <Link to={action.to} {...(action.replace ? { replace: true } : {})}>
          {action.label}
        </Link>
      </Button>
    );
  return (
    <Button id={action.id} variant={variant} onClick={action.onClick}>
      {action.label}
    </Button>
  );
}
