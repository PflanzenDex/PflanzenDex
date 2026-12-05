import type { ReactNode } from "react";
import { FormSheet } from "@/shared/patterns/responsive/form-sheet/form-sheet";
import { Banner, type BannerAction } from "@/shared/patterns/states/banner/banner";
import { cn } from "@/shared/lib/utils";
import { DelayedSkeleton } from "@/shared/ui/skeleton.delayed";

/**
 * The page of the module on the page colour, flat (US-QS-32, SG-SHAPE-06): no frame and no border around it, so a group
 * inside it is not nested in a frame. `className` lets a one-screen page pass its height down to the list (issue 1029).
 */
export function PageFrame({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn("min-w-0 px-4 py-6 text-foreground md:p-7", className)}>{children}</div>
  );
}

/** A page shown inside another destination is not framed in a card of its own (US-QS-14). */
export function Plain({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("min-w-0", className)}>{children}</div>;
}

export const SUBTITLE = "mb-1 text-base font-semibold";

/** Layout of the card grids (upward only, DS-12): one column on a phone, more as there is room. */
export const GRID = "m-0 grid list-none grid-cols-1 gap-3 p-0 sm:grid-cols-2 lg:grid-cols-3";
/** The care profile cards are wider (a row of controls each): two columns at most. */
/**
 * The care profiles: two columns once their container is 42 rem wide, so the page shows two and the 384 px pane of the
 * species profile one (a container query, not the window width: issue 1182). The parent carries `@container`.
 */
export const PROFILE_GRID = "m-0 grid list-none grid-cols-1 gap-3 p-0 @2xl:grid-cols-2";
export const CARD =
  "grid min-w-0 content-start gap-1 break-words rounded-card bg-secondary p-3 text-secondary-foreground";

/** Secondary text: explanations, the "Art:" lines of a card. */
export function Quiet(props: { children: ReactNode; className?: string; live?: boolean }) {
  return (
    <p
      className={cn("text-sm text-muted-foreground", props.className)}
      aria-live={props.live ? "polite" : undefined}
    >
      {props.children}
    </p>
  );
}

/** The one loading status of a part (DS-56): its text shows only after the delay (DS-57, issue 1726). */
export function LoadingNote({ children }: { children: ReactNode }) {
  return (
    <DelayedSkeleton>
      <p role="status" className="text-sm text-muted-foreground">
        {children}
      </p>
    </DelayedSkeleton>
  );
}

/** What a view says to do next (P-09). */
export function NextAction({ children }: { children: ReactNode }) {
  return <p className="font-semibold">{children}</p>;
}

/** The result of an action ("saved", "archived"), announced politely (P-10). */
export function Status({ children }: { children: ReactNode }) {
  return (
    <p role="status" className="mb-3 rounded-lg border border-border p-3">
      {children}
    </p>
  );
}

/**
 * A refusal or a failed load that stays visible until the keeper acts (P-10): the one error tone, a red border and the
 * error mark, read at once (SG-COLOR-04, SG-STATE-03). Amber is for deviations only, never for an error.
 */
export function ErrorNotice({
  children,
  title,
  action,
  onDismiss,
}: {
  children: ReactNode;
  title?: string;
  action?: BannerAction;
  /**
   * Gives the notice its "Hinweis schließen" control (a key conflict frees its key, US-QS-03): pass `error.dismiss` of the
   * refusal that the notice shows, it is set for a key conflict only.
   */
  onDismiss?: (() => void) | undefined;
}) {
  return (
    <Banner
      variant="error"
      className="mb-3"
      {...(title ? { title } : {})}
      {...(action ? { action } : {})}
      {...(onDismiss ? { onDismiss } : {})}
    >
      <div className="grid gap-1">{children}</div>
    </Banner>
  );
}

/** A row of buttons: wraps as whole buttons instead of breaking inside a word. */
export function Actions({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("mt-3 flex flex-wrap gap-2", className)}>{children}</div>;
}

/**
 * The frame of a task on a plant in its sheet (US-QS-32, SG-SHEET-02, SG-HEAD-01): the sheet with the task as its title, the
 * plant's name as the first line, and what the write does in one quiet line (P-09). The actions of the form are its `FormBar`
 * in the top bar of the sheet; "Abbrechen" is the close of the sheet, so the question "Eingabe verwerfen?" is asked by the
 * address of the form. A form that edits stored values opens on its title on a touch device (SG-SHEET-07).
 */
export function PlantTask(props: {
  title: string;
  name: string;
  /** What the write does in one quiet line; a task whose own line says it leaves it out (the marker, #1978). */
  quiet?: ReactNode;
  onClose: () => void;
  asking?: boolean | undefined;
  editsStored?: boolean;
  children: ReactNode;
}) {
  return (
    <FormSheet
      title={props.title}
      onClose={props.onClose}
      asking={props.asking}
      editsStored={props.editsStored}
    >
      <div className="flex min-w-0 flex-col gap-2">
        <p className="m-0 break-words font-semibold">{props.name}</p>
        {props.quiet ? <Quiet className="mb-5">{props.quiet}</Quiet> : null}
        {props.children}
      </div>
    </FormSheet>
  );
}
