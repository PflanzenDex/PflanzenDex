import { Link } from "react-router";
import { X } from "lucide-react";
import { NetworkSlot } from "@/shared/ui/button.network-gate";
import { Button } from "@/shared/ui/button";
import { texts } from "@/shared/lib/text-rules/texts";
import { accountAddress } from "@/shared/patterns/navigation/navigation/navigation";
import { FUNCTION_UNLOCKED, isGestureOccasion, type NoteOccasion } from "../hint-api";
import table from "../hint.de.json";
import { GestureChips } from "./gesture-chips/gesture-chips";
import { useHintSave } from "./use-hint-save";

const t = texts(table);
type Token = () => Promise<string | undefined>;

/** The table key of each plain sentence (the keys of a table are camel case, FR-QG-26); both decks name the same gestures. */
const SENTENCE = {
  first_plant_saved: "firstPlantSaved",
  first_measurement: "firstMeasurement",
  deck_gestures: "deckGestures",
  match_gestures: "deckGestures",
} as const;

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

/**
 * One calm hint (US-ONB-07): a short note at the place where it helps, no modal, no overlay, no blocking. Showing it is
 * recorded once (it starts the 7 days); "Hinweis schließen" stores the dismissal per account and the note never returns. A failed
 * save keeps the note and says so (P-10). Announced as text for screen readers, reachable by keyboard (NFR-13).
 * A gesture note (US-ENT-01, US-TAU-02) also carries the three chips, and it counts as dismissed once its deck decided a card
 * (`decided`, see `useHintSave`).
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
  return (
    <aside
      aria-label={t("note.label")}
      role="status"
      className="flex flex-wrap items-center gap-3 rounded-xl border border-border px-3 py-2"
    >
      {/* The text asks for 12 rem (flex basis), so at 200 % text the close icon wraps below it instead of squeezing the
          words (SG-TYPE-04); min-w-0 lets it shrink to the row, so a 360 px phone never scrolls sideways. */}
      {/* A hint is secondary content: 14 px (`text-sm`, SG-TYPE-02). */}
      <div className="grid min-w-0 flex-1 basis-48 gap-1.5">
        <p className="m-0 text-sm">
          <NoteText occasion={occasion} />
        </p>
        {isGestureOccasion(occasion) && <GestureChips />}
      </div>
      <NetworkSlot visible={false}>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={t("note.close")}
          needsNetwork
          onClick={close}
        >
          <X aria-hidden="true" className="size-4" />
        </Button>
      </NetworkSlot>
      {failed && (
        <p className="m-0 w-full text-sm" role="alert">
          {t("note.failed")}
        </p>
      )}
    </aside>
  );
}
