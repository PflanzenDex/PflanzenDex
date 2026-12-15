import { useRef, useState } from "react";
import { useReturnFocus } from "@/shared/feedback/undo-row/use-undo";
import { texts } from "@/shared/lib/text-rules/texts";
import { useAnnounce } from "@/shared/platform/announcer/context";
import { useInvalidate } from "../../../../shared/data";
import { loadLockedCount, type KeeperStyle } from "../keeper-style-api";
import { useSaveStyle, type StyleLine } from "../style-parts/style-parts";
import table from "../keeper-style.de.json";
import { useStyleUndo } from "./use-style-undo";

const ui = texts(table);

type Token = () => Promise<string | undefined>;

/**
 * What the change really did, from the lock state of the account (F-0313, SG-FEED-01): "many" opens everything. A switch back
 * locks nothing again (P-10), so the line says so when nothing is left to wait for; where some function is still locked the
 * select already says "nach und nach", and the announcer says it once, with no second box. A lock state that did not load
 * says only what is always true.
 */
async function describeChange(props: { api: string; token: Token }, style: KeeperStyle) {
  if (style === "many") return { line: ui("result.many"), quiet: null };
  const tok = await props.token();
  const locked = tok ? await loadLockedCount(props.api, tok) : null;
  if (locked === null || !locked.ok) return { line: ui("result.fewUnknown"), quiet: null };
  return locked.value > 0
    ? { line: null, quiet: ui("result.fewLocked") }
    : { line: ui("result.fewOpen"), quiet: null };
}

/**
 * The style of the profile with what a change of it shows (US-ONB-03, F-0313): the saved style, the result line and the undo
 * of a switch to many. A switch that opened functions says it once through the live region and keeps the line with
 * "Rückgängig" for 8 s; the line stays afterwards. Any other change reads the lock state and says what is the case. Every
 * save or undo refreshes the lock reads of the app (`["onboarding"]`).
 */
export function useStyleChange(props: { api: string; token: Token }, stored: KeeperStyle) {
  const [style, setStyle] = useState(stored);
  const [line, setLine] = useState<StyleLine | null>(null);
  const refresh = useInvalidate(["onboarding"]);
  const announce = useAnnounce();
  const latest = useRef(0);
  const field = useRef<HTMLSelectElement>(null);
  const settle = (next: KeeperStyle) => {
    setStyle(next);
    setLine(null);
    refresh();
    const mine = (latest.current += 1);
    void describeChange(props, next).then((result) => {
      if (mine !== latest.current) return;
      setLine(result.line === null ? null : { text: result.line, announced: false });
      if (result.quiet) announce?.announce(result.quiet);
    });
  };
  const undo = useStyleUndo(props, () => settle("few"));
  const { save, saving, error } = useSaveStyle(props, (saved) => {
    undo.end();
    if (saved.style === "many" && saved.opened.length > 0) {
      latest.current += 1;
      setStyle("many");
      refresh();
      setLine({ text: ui("result.many"), announced: true });
      undo.offer(saved.opened, ui("result.many"));
      return;
    }
    settle(saved.style);
  });
  useReturnFocus(undo.offered, field);
  const busy = saving || undo.undoing;
  return {
    style,
    line,
    field,
    busy,
    error: error ?? undo.error,
    pick: (next: KeeperStyle) => void save(next),
    onUndo: undo.offered ? () => void undo.undo() : null,
  };
}
