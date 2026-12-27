import type { GrowthFigure } from "@pflanzendex/core";
import { useCalmMode } from "../../calm-mode/use-calm-mode";
import { growthFigureText } from "../growth-moment-note/growth-moment-note";

/**
 * "N cm gewachsen seit <Datum>" under "Letzte Messung" of the plant page (US-ACH-05): plain text, no celebration and no live
 * region. The figure is part of the plant's card, so the line stands at the first paint and moves nothing later (DS-54). The
 * server leaves it out in calm mode (US-ACH-08); a card read before calm mode was switched on still carries it, so a known
 * calm mode hides it. The setting is not waited for: that would bring the line late again.
 */
export function GrowthSince(props: {
  api: string;
  token: () => Promise<string | undefined>;
  figure: GrowthFigure;
}) {
  const calm = useCalmMode(props.api, props.token);
  return calm ? null : <p>{growthFigureText(props.figure)}</p>;
}
