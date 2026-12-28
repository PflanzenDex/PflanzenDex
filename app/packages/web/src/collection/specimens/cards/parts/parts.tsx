import type { ReactNode } from "react";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { TextPair } from "@/shared/patterns/layout/text-pair/text-pair";
import { FormSheet } from "@/shared/patterns/responsive/form-sheet/form-sheet";
import { Banner, type BannerAction } from "@/shared/patterns/states/banner/banner";
import { cn } from "@/shared/lib/utils";
import { plantNameText } from "@/shared/species-name/species-name";
import { DelayedSkeleton } from "@/shared/ui/skeleton.delayed";
import { FormBar } from "@/shared/ui/form-bar";
import { refusalText } from "@/shared/lib/error-text";
import type { ApiError } from "../../../../shared/data";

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

/** The surface of a card. It brings no distance between its parts: the card holds a part that does (SG-SHAPE-07). */
export const CARD =
  "grid min-w-0 content-start break-words rounded-card bg-secondary p-3 text-secondary-foreground";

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
    <p role="status" className="rounded-lg border border-border p-3">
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
      {...(title ? { title } : {})}
      {...(action ? { action } : {})}
      onDismiss={onDismiss}
    >
      <TextPair>{children}</TextPair>
    </Banner>
  );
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
  /** The scientific name of its species, so a name that is that name stands in italics (SG-TYPE-06). */
  scientific?: string | null | undefined;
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
      <Stack>
        <TextPair>
          <p className="m-0 break-words font-semibold">
            {plantNameText(props.name, props.scientific)}
          </p>
          {props.quiet ? <Quiet>{props.quiet}</Quiet> : null}
        </TextPair>
        {props.children}
      </Stack>
    </FormSheet>
  );
}

/** The end of the form of a plant task: the refusal of the save (P-10) over the bar that submits the form (SG-SHEET-04). */
export function TaskFormEnd(props: {
  error: ApiError | null;
  formId: string;
  confirmName: string;
  label: string;
  pending: boolean;
}) {
  return (
    <>
      {props.error && (
        <ErrorNotice>
          <p>{refusalText(props.error)}</p>
        </ErrorNotice>
      )}
      <FormBar
        formId={props.formId}
        confirmName={props.confirmName}
        pending={props.pending}
        needsNetwork
      >
        {props.label}
      </FormBar>
    </>
  );
}
