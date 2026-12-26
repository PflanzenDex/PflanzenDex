import type { ReactNode } from "react";
import { Link } from "react-router";
import { CircleAlert, Sprout, type LucideIcon } from "lucide-react";
import { Button } from "@/shared/ui/button";
import { cn } from "@/shared/lib/utils";
import { useReportFailure } from "./empty-state.report";

/**
 * What the next step does: runs a handler, opens a plain address (`href`), or leads to another address of the app (`to`,
 * a router link: no reload; `replace` takes the place of the current entry, as a page with nothing to show leaves it).
 */
export type EmptyStateAction = { label: string } & (
  | {
      /** Runs with the click: a caller that opens a layer from the button hands the button on as the layer's opener. */
      onClick: (event: React.MouseEvent<HTMLButtonElement>) => void;
      /** The id of the button: a layer opener carries `layerOpenerId`, so the focus finds it again (US-QS-15). */
      id?: string;
      /** The step writes at once: offline it is inactive and says why below it (US-QS-30, SG-BTN-05). */
      needsNetwork?: boolean;
      href?: undefined;
      to?: undefined;
      replace?: undefined;
    }
  | { href: string; onClick?: undefined; to?: undefined; replace?: undefined }
  | { to: string; replace?: boolean; state?: unknown; onClick?: undefined; href?: undefined }
);

export type EmptyStateProps = {
  title: string;
  /** One short line between the title and the description, built by the caller, for example the counts of a deck (US-TAU-02, `metaParts`). */
  meta?: ReactNode;
  description?: string;
  /** The next step (P-09). Required in practice: every empty or error view offers one. */
  action?: EmptyStateAction;
  /** A second, plain action beside the filled one (SG-BTN-01, tertiary: text only), e.g. "Zur Sammlung" (US-QS-32). */
  secondary?: EmptyStateAction;
  /** `error` is announced as an alert and tells the frame around that the page shows a failure; `empty` is plain content. */
  variant?: "empty" | "error";
  /** The lucide mark of an empty state (SG-ICON-01, SG-ILLU-02); `Sprout` when the caller passes none. The error has its own mark. */
  icon?: LucideIcon | undefined;
  /** Without the icon tile and with less room: for a state below a notice that already says most of it (issue 1343). */
  compact?: boolean;
  className?: string;
  /** Heading level of the title: 1 when the state is the whole page (its one h1), 2 on a page with its own h1, 3 inside a section of a page (US-QS-14, US-QS-32). */
  level?: 1 | 2 | 3;
  /** Receives the title; it is then focusable (`tabIndex=-1`) so a view can move the focus there when it replaces another (SC 2.4.3). */
  titleRef?: React.Ref<HTMLHeadingElement>;
};

/**
 * The mark of a state, decorative and hidden from assistive technology (SG-ICON-02). An error always draws its own mark,
 * a red circle on a neutral tile, never the green accent tile of an empty place (SG-STATE-03, SG-COLOR-04).
 */
function IconTile({ variant, icon }: { variant: "empty" | "error"; icon: LucideIcon | undefined }) {
  if (variant === "error")
    return (
      <span
        aria-hidden="true"
        className="flex size-14 items-center justify-center rounded-tile bg-muted"
      >
        <CircleAlert aria-hidden="true" className="size-6 text-destructive" />
      </span>
    );
  const Mark = icon ?? Sprout;
  return (
    <span
      aria-hidden="true"
      className="flex size-14 items-center justify-center rounded-tile bg-accent text-accent-foreground"
    >
      <Mark aria-hidden="true" className="size-6" />
    </span>
  );
}

/** The button of an action: a router link with `to`, a plain link with an `href`, else a button that runs its handler (US-QS-07). */
function ActionControl({ action, variant }: { action: EmptyStateAction; variant: ButtonVariant }) {
  if (action.to !== undefined)
    return (
      <Button asChild variant={variant}>
        <Link to={action.to} replace={action.replace === true} state={action.state}>
          {action.label}
        </Link>
      </Button>
    );
  return action.href !== undefined ? (
    <Button asChild variant={variant}>
      <a href={action.href}>{action.label}</a>
    </Button>
  ) : (
    <Button
      id={action.id}
      variant={variant}
      onClick={action.onClick}
      needsNetwork={action.needsNetwork === true}
    >
      {action.label}
    </Button>
  );
}

type ButtonVariant = "default" | "tinted" | "plain";

/** The lines under the title: the meta line, then the description; each only when the caller gives it. */
function Copy(props: { meta: ReactNode; description: string | undefined }) {
  const { meta, description } = props;
  return (
    <>
      {meta ? <p className="text-sm">{meta}</p> : null}
      {description ? (
        <p className="max-w-prose break-words text-sm text-muted-foreground">{description}</p>
      ) : null}
    </>
  );
}

/**
 * Empty or error state of a list, table or detail view (US-QS-07, DS-26, P-09): says what happened and what to do next. It
 * stands in the flow of the page, so it has no shadow (SG-SHAPE-05); 24 px padding and 16 px between its parts
 * (SG-STATE-09), 12 px and 8 px when `compact` (SG-SHAPE-08).
 */
export function EmptyState({
  title,
  meta,
  description,
  action,
  secondary,
  variant = "empty",
  icon,
  compact = false,
  className,
  level = 2,
  titleRef,
}: EmptyStateProps) {
  const Title = level === 1 ? "h1" : level === 3 ? "h3" : "h2";
  // A failure the keeper sees: the frame then does not call an address unknown (US-QS-32, issue 3188).
  useReportFailure(variant === "error");
  return (
    <div
      role={variant === "error" ? "alert" : undefined}
      className={cn(
        "flex min-w-0 flex-col items-center rounded-card bg-card text-center",
        compact ? "gap-2 p-3" : "gap-4 p-6",
        variant === "error" && "border border-destructive",
        className,
      )}
    >
      {compact ? null : <IconTile variant={variant} icon={icon} />}
      <Title
        ref={titleRef}
        tabIndex={titleRef ? -1 : undefined}
        className="break-words text-base font-semibold focus:outline-none"
      >
        {title}
      </Title>
      <Copy meta={meta} description={description} />
      {action ? (
        <ActionControl action={action} variant={variant === "error" ? "tinted" : "default"} />
      ) : null}
      {secondary ? <ActionControl action={secondary} variant="plain" /> : null}
    </div>
  );
}
