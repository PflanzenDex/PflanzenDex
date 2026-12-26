import { ArrowLeft, ArrowRight, ArrowUp } from "lucide-react";
import { Badge } from "@/shared/ui/badge";
import { texts } from "@/shared/lib/text-rules/texts";
import type { GestureOccasion } from "../../hint-api";
import table from "../../hint.de.json";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";

const t = texts(table);

/** The words of the buttons of each deck (issue 2720): "Entdecken" has Kein Interesse and Wünschen, the match deck Ablehnen and Anfragen. */
const WORDS = {
  deck_gestures: { no: "gesture.deck.no", yes: "gesture.deck.yes" },
  match_gestures: { no: "gesture.match.no", yes: "gesture.match.yes" },
} as const;

/** The three answers with the way to swipe for each: left No, up Later, right Yes (US-ENT-01, US-TAU-02), each in the words of its deck. */
const chipsOf = (occasion: GestureOccasion) =>
  [
    { text: WORDS[occasion].no, Arrow: ArrowLeft },
    { text: "gesture.later", Arrow: ArrowUp },
    { text: WORDS[occasion].yes, Arrow: ArrowRight },
  ] as const;

/**
 * Three small labelled chips beside the gesture note (US-ENT-01): the word of the deck's own button and an arrow, so colour or icon
 * alone never carries the meaning (NFR-13). They are text, not buttons (`Badge` is not interactive), and the sentence of the note
 * says the same, so a screen reader skips them (`aria-hidden`) instead of reading the answers twice. In a window below 780 px of
 * height they are gone (`display: none`): the note keeps its short text, so the deck keeps its room (US-QS-15, issue 2720).
 */
export function GestureChips({ occasion }: { occasion: GestureOccasion }) {
  return (
    <div aria-hidden="true" className="[@media(max-height:780px)]:hidden">
      <ControlRow as="ul">
        {chipsOf(occasion).map(({ text, Arrow }) => (
          <li key={text}>
            <Badge variant="outline">
              <Arrow aria-hidden="true" className="size-3.5" />
              {t(text)}
            </Badge>
          </li>
        ))}
      </ControlRow>
    </div>
  );
}
