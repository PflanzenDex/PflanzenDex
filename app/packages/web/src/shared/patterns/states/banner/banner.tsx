import { cva, type VariantProps } from "class-variance-authority";
import { CircleCheck, Info, OctagonAlert, TriangleAlert, X, type LucideIcon } from "lucide-react";
import * as React from "react";
import { Button } from "@/shared/ui/button";
import { NetworkSlot } from "@/shared/ui/button.network-gate";
import { cn } from "@/shared/lib/utils";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "./banner.de.json";

const ui = texts(table);

/**
 * Banner looks (US-QS-07, DS-34). Colour only supports the meaning: every variant has an icon and text (DS-38). The padding
 * is 12 px with the border inside it (SG-SHAPE-08), so its content stands where the content of a borderless group stands:
 * 11 px of padding and the 1 px border. The icon and the gap after it are px, so at 200 % text they leave the room to the
 * words and to the button of the action (issue 2355).
 */
const bannerVariants = cva(
  "flex min-w-0 items-start gap-[12px] rounded-card border p-[calc(--spacing(3)-1px)] text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
  {
    variants: {
      variant: {
        info: "border-border bg-secondary text-secondary-foreground",
        success: "border-primary bg-accent text-accent-foreground",
        warning: "border-warning-border bg-warning text-warning-foreground",
        error: "border-destructive bg-card text-card-foreground",
      },
    },
    defaultVariants: { variant: "info" },
  },
);

type BannerVariant = NonNullable<VariantProps<typeof bannerVariants>["variant"]>;

const ICONS: Record<BannerVariant, LucideIcon> = {
  info: Info,
  success: CircleCheck,
  warning: TriangleAlert,
  error: OctagonAlert,
};

export type BannerAction = {
  label: string;
  onClick: () => void;
  /** The action writes at once: offline it is inactive and says why below it (US-QS-30, SG-BTN-05). */
  needsNetwork?: boolean | undefined;
};

/** The accessible name of the close control of a notice (German). */
const DISMISS_LABEL = ui("dismiss");

export type BannerProps = Omit<React.HTMLAttributes<HTMLDivElement>, "title"> &
  VariantProps<typeof bannerVariants> & {
    /** Short heading; the text below says what to do next (P-09). */
    title?: string;
    action?: BannerAction;
    /** Shows a close button; the banner stays until the caller takes it away (P-10). */
    onDismiss?: (() => void) | undefined;
    /** Accessible name of the close button (German default). */
    dismissLabel?: string;
  };

/** The button of a banner's action; one that writes at once has its reason on a line of its own, in the banner's colour. */
function ActionButton({ action }: { action: BannerAction }) {
  // type="button": a banner inside a form must not submit it (US-QS-03).
  const button = (
    <Button
      type="button"
      variant="tinted"
      size="sm"
      className="mt-2"
      onClick={action.onClick}
      needsNetwork={action.needsNetwork === true}
    >
      {action.label}
    </Button>
  );
  if (action.needsNetwork !== true) return button;
  return <NetworkSlot className="mt-1 block text-inherit">{button}</NetworkSlot>;
}

/**
 * Persistent inline alert for states that last (offline, unknown zone, failed sync) (US-QS-07, P-09, P-10). `error`
 * is `role="alert"` (read at once), the other variants are `role="status"` (read politely). It never disappears on
 * its own; an action and a dismiss button are optional.
 */
const Banner = React.forwardRef<HTMLDivElement, BannerProps>(
  (
    {
      className,
      variant,
      title,
      action,
      onDismiss,
      dismissLabel = DISMISS_LABEL,
      children,
      ...props
    },
    ref,
  ) => {
    const kind: BannerVariant = variant ?? "info";
    const Icon = ICONS[kind];
    return (
      <div
        ref={ref}
        role={kind === "error" ? "alert" : "status"}
        className={cn(bannerVariants({ variant }), "forced-colors:border-[CanvasText]", className)}
        {...props}
      >
        <Icon
          aria-hidden="true"
          className={cn("mt-0.5 size-[20px] shrink-0", kind === "error" && "text-destructive")}
        />
        <div className="min-w-0 flex-1 break-words">
          {title ? <p className="font-semibold">{title}</p> : null}
          {children ? <div>{children}</div> : null}
          {action ? <ActionButton action={action} /> : null}
        </div>
        {onDismiss ? (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={dismissLabel}
            onClick={onDismiss}
            className="-m-2 shrink-0"
          >
            <X aria-hidden="true" className="size-5" />
          </Button>
        ) : null}
      </div>
    );
  },
);
Banner.displayName = "Banner";

/**
 * The one control of a key conflict in a notice that is no Banner (a refusal line of a form or a list, US-QS-03, P-10):
 * "Hinweis schließen" frees the key the write holds and clears the refusal, so the keeper can go on. The error of
 * `useWriteAction` carries `dismiss` for `idempotency.key_conflict` only, so every other refusal shows none. Place it
 * inside the notice, after its text; it is `type="button"`, so it never submits a form around it.
 */
function RefusalClose({ error }: { error: { dismiss?: (() => void) | undefined } | null }) {
  if (!error?.dismiss) return null;
  return (
    <Button
      type="button"
      variant="tinted"
      size="sm"
      className="mt-2 flex w-fit"
      onClick={error.dismiss}
    >
      {DISMISS_LABEL}
    </Button>
  );
}

/** A new refusal comes into view and takes the focus when no control holds it, as after a "Rückgängig" that left with it. */
function showRefusal(el: HTMLDivElement | null) {
  if (!el) return;
  el.scrollIntoView?.({ block: "nearest" });
  const active = document.activeElement;
  if (active === null || active === document.body) el.focus({ preventScroll: true });
}

/**
 * For the error Banner of a refused action (P-10, US-QS-14): spread it on the banner and give the banner a `key` that changes
 * with every refusal, so a second identical one is a new alert, read and brought into view again. The focus never falls to
 * the page body.
 */
const REFUSAL = { ref: showRefusal, tabIndex: -1 } as const;

export { Banner, REFUSAL, RefusalClose, bannerVariants };
