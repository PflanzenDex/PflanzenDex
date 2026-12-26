import { useRef } from "react";
import { Link } from "react-router";
import { X } from "lucide-react";
import { NetworkSlot } from "@/shared/ui/button.network-gate";
import { Button } from "@/shared/ui/button";
import { cn } from "@/shared/lib/utils";
import { useFocusNear } from "@/shared/feedback/undo-row/use-focus-near";
import { Banner } from "@/shared/patterns/states/banner/banner";
import { texts } from "@/shared/lib/text-rules/texts";
import {
  ADD_PLANT_ADDRESS,
  accountAddress,
} from "@/shared/patterns/navigation/navigation/navigation";
import {
  ACHIEVEMENTS_FIRST_PLANT,
  FUNCTION_UNLOCKED,
  isGestureOccasion,
  type NoteOccasion,
} from "../hint-api";
import table from "../hint.de.json";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { GestureChips } from "./gesture-chips/gesture-chips";
import { useHintSave } from "./use-hint-save";

const t = texts(table);
type Token = () => Promise<string | undefined>;

/** The table key of each plain sentence (the keys of a table are camel case, FR-QG-26); each deck names the words of its own buttons. */
const SENTENCE = {
  first_plant_saved: "firstPlantSaved",
  first_measurement: "firstMeasurement",
  achievements_first_plant: "achievementsFirstPlant",
  deck_gestures: "deckGestures",
  match_gestures: "matchGestures",
} as const;

/** The short text of a gesture note in a short window: the same words in one short sentence, no second sentence, no chips. */
const SHORT_SENTENCE = {
  deck_gestures: "deckGesturesShort",
  match_gestures: "matchGesturesShort",
} as const;

/**
 * Below 780 px of window height a gesture note shrinks to its short text without the chips (US-QS-15, issue 2720): the long note takes 141 px at 360 px width (three lines and the chips), and the match deck, whose card is at its least
 * height, scrolls inside itself below 758 px of height (measured at 360 px width, 100 % text; 780 leaves 22 px of room, starting
 * value, assumption). The media query switches the parts, no script measures; the part that is not shown is `display: none`, so a
 * screen reader reads the text that is shown and never both.
 */
const SHORT_HIDDEN = "[@media(max-height:780px)]:hidden";
const SHORT_ONLY = "hidden [@media(max-height:780px)]:block";
/** The row of a short note is as high as its 44 px close icon: no padding above or below, so the note takes 46 px, not 68. */
const SHORT_FLUSH = "[@media(max-height:780px)]:py-0";

/**
 * The sentence of a note (SG-COPY-05). The function note names where the function is: its phrase links to
 * "Was die App kann" (`functions` of "Konto"), so the keeper can open it from the note.
 */
function NoteText({ occasion }: { occasion: NoteOccasion }) {
  if (occasion !== FUNCTION_UNLOCKED) return <>{t(SENTENCE[occasion])}</>;
  return (
    <>
      {t("functionUnlocked.before")}
      <Link to={accountAddress("functions")} className="underline">
        {t("functionUnlocked.link")}
      </Link>
      {t("functionUnlocked.after")}
    </>
  );
}

/** The step a note names, as its button (US-ACH-02): only the note of "Erfolge" has one. */
function NoteAction({ occasion }: { occasion: NoteOccasion }) {
  if (occasion !== ACHIEVEMENTS_FIRST_PLANT) return null;
  return (
    <Button asChild variant="tinted" className="self-start">
      <Link to={ADD_PLANT_ADDRESS}>{t("achievementsFirstPlant.action")}</Link>
    </Button>
  );
}

/**
 * "Hinweis schließen". When the note goes while the focus is on it, the focus moves to what took its place, not to the body
 * (US-QS-15, `useFocusNear`), for every occasion.
 */
function NoteClose({ onClose }: { onClose: () => void }) {
  const button = useRef<HTMLButtonElement>(null);
  useFocusNear(button, true);
  return (
    <NetworkSlot visible={false}>
      <Button
        ref={button}
        type="button"
        variant="ghost"
        size="icon"
        aria-label={t("note.close")}
        needsNetwork
        onClick={onClose}
      >
        <X aria-hidden="true" className="size-4" />
      </Button>
    </NetworkSlot>
  );
}

/**
 * One calm hint (US-ONB-07): a short note at the place where it helps, no modal, no overlay, no blocking. Showing it is
 * recorded once (it starts the 7 days); "Hinweis schließen" stores the dismissal per account and the note never returns. A failed
 * save keeps the note and says so (P-10). Announced as text for screen readers, reachable by keyboard (NFR-13).
 * A gesture note (US-ENT-01, US-TAU-02) names the words of its own deck's buttons, also carries the three chips, and it counts as
 * dismissed once its deck decided a card (`decided`, see `useHintSave`). In a short window it is the short text without the chips.
 * The note of "Erfolge" (US-ACH-02) carries the step it names as a button, "Pflanze anlegen".
 */
export function HintNote(props: {
  occasion: NoteOccasion;
  api: string;
  token: Token;
  onGone: () => void;
  /** How many cards of the deck were decided (swipe, button or key): a decision dismisses the note without a click on its icon. */
  decided?: number;
}) {
  const { occasion } = props;
  const { early, failed, close } = useHintSave({ ...props, decided: props.decided ?? 0 });
  // A card was decided before the note arrived: the keeper never saw it, so it stays hidden while the dismissal is stored.
  if (early) return null;
  const gesture = isGestureOccasion(occasion);
  return (
    <aside
      aria-label={t("note.label")}
      role="status"
      // 12 px to the content with the border inside the padding (SG-SHAPE-08): 11 px and the 1 px border.
      className={cn(
        "rounded-xl border border-border p-[calc(--spacing(3)-1px)]",
        gesture && SHORT_FLUSH,
      )}
    >
      <ControlRow>
        {/* The text asks for 12 rem (flex basis), so at 200 % text the close icon wraps below it instead of squeezing the
            words (SG-TYPE-04); min-w-0 lets it shrink to the row, so a 360 px phone never scrolls sideways. */}
        {/* A hint is secondary content: 14 px (`text-sm`, SG-TYPE-02). */}
        <div className="min-w-0 flex-1 basis-48">
          <Stack dense>
            <p className={cn("m-0 text-sm", gesture && SHORT_HIDDEN)}>
              <NoteText occasion={occasion} />
            </p>
            {gesture && (
              <>
                <p className={cn("m-0 text-sm", SHORT_ONLY)}>{t(SHORT_SENTENCE[occasion])}</p>
                <GestureChips occasion={occasion} />
              </>
            )}
            <NoteAction occasion={occasion} />
          </Stack>
        </div>
        <NoteClose onClose={close} />
        {failed && (
          <Banner variant="error" className="w-full">
            {t("note.failed")}
          </Banner>
        )}
      </ControlRow>
    </aside>
  );
}
