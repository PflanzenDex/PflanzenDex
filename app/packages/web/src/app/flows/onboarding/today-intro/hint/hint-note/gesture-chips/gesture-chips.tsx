import { ArrowLeft, ArrowRight, ArrowUp } from "lucide-react";
import { Badge } from "@/shared/ui/badge";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../../hint.de.json";

const t = texts(table);

/** The three answers with the way to swipe for each: left No, up Later, right Yes (US-ENT-01, US-TAU-02). */
const CHIPS = [
  { text: "gesture.no", Arrow: ArrowLeft },
  { text: "gesture.later", Arrow: ArrowUp },
  { text: "gesture.yes", Arrow: ArrowRight },
] as const;

/**
 * Three small labelled chips beside the gesture note (US-ENT-01): the word and an arrow, so colour or icon alone never carries
 * the meaning (NFR-13). They are text, not buttons (`Badge` is not interactive), and the sentence of the note says the same, so
 * a screen reader skips them (`aria-hidden`) instead of reading the answers twice.
 */
export function GestureChips() {
  return (
    <ul aria-hidden="true" className="m-0 flex list-none flex-wrap gap-1.5 p-0">
      {CHIPS.map(({ text, Arrow }) => (
        <li key={text}>
          <Badge variant="outline">
            <Arrow aria-hidden="true" className="size-3.5" />
            {t(text)}
          </Badge>
        </li>
      ))}
    </ul>
  );
}
