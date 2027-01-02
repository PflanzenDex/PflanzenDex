import { useEffect, useRef } from "react";
import { Banner } from "@/shared/patterns/states/banner/banner";
import { Button } from "@/shared/ui/button.with-write";
import { errorText } from "@/shared/lib/error-text";
import { useSay } from "@/shared/platform/announcer/use-say";
import { texts } from "@/shared/lib/text-rules/texts";
import type { ApiError } from "../../shared/data";
import table from "../wishlist.de.json";
import { useCandidateWrite, type Outcome, type WishToPlant } from "./use-candidate-write";
import { namedOf } from "./use-wish-run";
import { nameInText, type NamedSpecies } from "@/shared/species-name/species-name";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { TextPair } from "@/shared/patterns/layout/text-pair/text-pair";

export { useCandidateWrite };
export type { Outcome, WishToPlant };

/** A bought wish on its way to its plant, as the create sheet names it, with the way to drop the link (US-WUN-05). */
export type WishOnTheWay = Pick<WishToPlant, "name" | "german" | "title"> & { onDrop: () => void };

const t = texts(table);

function Done(props: { done: Outcome; onCreateSpecimen?: (w: WishToPlant) => void }) {
  const { done, onCreateSpecimen } = props;
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!done.keepFocus) ref.current?.focus();
  }, [done]);
  return (
    <div ref={ref} tabIndex={-1} role="status" className="rounded-lg border border-primary p-3">
      <Stack dense align="start">
        <TextPair>
          <p>{nameInText(done.hint.text, done.name)}</p>
          <p className="font-semibold">{done.hint.nextAction}</p>
        </TextPair>
        {done.toPlant && onCreateSpecimen && (
          <CreateSpecimenButton wish={done.toPlant} onCreate={onCreateSpecimen} />
        )}
      </Stack>
    </div>
  );
}

/** The first step of the way to the plant (US-WUN-05): species preselected, the wish linked to the specimen. */
export function CreateSpecimenButton(props: {
  wish: WishToPlant;
  onCreate: (w: WishToPlant) => void;
  /** The filled next step after a purchase; a row of the bought list is tinted (SG-BTN-02). */
  variant?: "default" | "tinted";
  /** Names the wish in the accessible name when several buttons stand next to each other. */
  named?: boolean;
}) {
  return (
    <Button
      type="button"
      variant={props.variant}
      size="touch"
      aria-label={props.named ? t("create.label", { title: props.wish.title }) : t("create.button")}
      onClick={() => props.onCreate(props.wish)}
    >
      {t("create.button")}
    </Button>
  );
}

/**
 * "Wieder offen" on a row of the bought or the discarded wishes (US-WUN-03): the way back, with no question, because
 * "Gekauft" and "Verwerfen" undo it. It is the single action of a discarded row (tinted); next to "Pflanze anlegen" it is
 * plain, so a row holds one tinted button (SG-BTN-02, SG-BTN-06). The touch size is the one of its sibling. The name says
 * which wish it is for, and starts with the visible words (WCAG 2.5.3).
 */
export function ReopenButton(props: {
  wish: WishToPlant;
  onReopen: (w: WishToPlant) => void;
  busy: boolean;
  variant?: "tinted" | "plain";
}) {
  return (
    <Button
      type="button"
      variant={props.variant ?? "tinted"}
      size="touch"
      writing={props.busy}
      aria-label={t("reopen.label", { title: props.wish.title })}
      onClick={() => props.onReopen(props.wish)}
    >
      {t("reopen.button")}
    </Button>
  );
}

export function Alert({ error }: { error: ApiError }) {
  return (
    <Banner variant="error" onDismiss={error.dismiss}>
      {errorText(error.code)}
    </Banner>
  );
}

/** The outcome of the write that ran last (P-10): an error, or the confirmation with what comes next. */
export function WriteOutcome(props: {
  done: Outcome | null;
  error: ApiError | null;
  onCreateSpecimen?: (w: WishToPlant) => void;
}) {
  if (props.error) return <Alert error={props.error} />;
  if (!props.done) return null;
  return (
    <Done
      done={props.done}
      {...(props.onCreateSpecimen ? { onCreateSpecimen: props.onCreateSpecimen } : {})}
    />
  );
}

/** A line above the page that says what happened or what to do (P-09, P-10); it belongs to one address. */
export type PathNotice = {
  readonly kind: "status" | "alert";
  readonly text: string;
  readonly path: string;
  readonly retry?: () => void;
  /** The wish the line names, so its scientific name is italic (SG-TYPE-06, issue 2175). */
  readonly name?: NamedSpecies;
};

/**
 * The line that says a plant is on its way from a bought wish (US-WUN-05, P-10): above the page, and inside the create sheet
 * above its form, where the page behind it cannot be reached. "Verknüpfung abbrechen" drops the link.
 */
export function WishNote(props: {
  wish: Pick<WishToPlant, "name" | "german" | "title">;
  onDrop: () => void;
}) {
  return (
    <div role="status" className="rounded-lg border border-primary p-3">
      <Stack dense>
        <p className="m-0">
          {nameInText(t("path.note", { title: props.wish.title }), namedOf(props.wish))}
        </p>
        <div>
          <Button type="button" variant="plain" size="touch" onClick={props.onDrop}>
            {t("path.drop")}
          </Button>
        </div>
      </Stack>
    </div>
  );
}

/**
 * What the keeper sees above the page while a bought wish is on its way to the specimen (US-WUN-05), and the outcome of
 * the link afterwards. The app owns the state (it wires `wishlist`, `catalog` and `collection`); this only shows it. The
 * outcome stands on the page of the new plant (`/collection/plant/<id>`, FX-41.2), which the keeper lands on: the text is
 * also said to the shared live region, because the arrival at the page says its title (SG-FEED-04, P-10).
 */
export function PathNotes(props: {
  wish: WishToPlant | null;
  notice: PathNotice | null;
  /** The current address: a notice shows only on its own page. */
  pathname: string;
  onDrop: () => void;
}) {
  const { wish, notice, onDrop } = props;
  const say = useSay();
  const text = notice && notice.path === props.pathname ? notice.text : null;
  useEffect(() => {
    if (text) say(text);
  }, [text, say]);
  return (
    <>
      {wish && <WishNote wish={wish} onDrop={onDrop} />}
      {notice && notice.path === props.pathname && (
        <div
          role={notice.kind === "alert" ? "alert" : "status"}
          className="rounded-lg border border-border p-3"
        >
          <Stack dense>
            <p>{nameInText(notice.text, notice.name)}</p>
            {notice.retry && (
              <div>
                <Button
                  type="button"
                  variant="tinted"
                  size="touch"
                  needsNetwork
                  onClick={notice.retry}
                >
                  {t("path.retry")}
                </Button>
              </div>
            )}
          </Stack>
        </div>
      )}
    </>
  );
}
