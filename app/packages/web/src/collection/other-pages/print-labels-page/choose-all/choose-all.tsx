// The first row of the picker on the label page (US-BES-17): "Alle auswählen" picks every active plant, also those of
// pages that are not loaded yet; unticking it clears the choice.
import { useEffect, useRef, useState } from "react";
import type { SpecimenCard } from "@pflanzendex/core";
import { CheckRow } from "@/shared/lists/check-row/check-row";
import { GROUP } from "@/shared/lists/grouped-list/group-classes";
import { refusalText } from "@/shared/lib/error-text";
import { texts } from "@/shared/lib/text-rules/texts";
import { TextPair } from "@/shared/patterns/layout/text-pair/text-pair";
import { Banner } from "@/shared/patterns/states/banner/banner";
import { SIGN_IN, tabRefusal, type ApiError, type Response } from "@/shared/data";
import { loadAllCards } from "../../../specimens/cards/cards-api";
import type { CardPages } from "../../../specimens/cards/use-card-pages";
import table from "./choose-all.de.json";

type Token = () => Promise<string | undefined>;
const ui = texts(table);

/** Every active plant, with the token and the tab check of every read (US-QS-07). */
async function readAll(api: string, token: Token): Promise<Response<SpecimenCard[]>> {
  const t = await token();
  if (!t) return { ok: false, error: SIGN_IN };
  const refused = await tabRefusal();
  return refused ? { ok: false, error: refused } : loadAllCards(api, t);
}

/**
 * The row is ticked while every plant of the list is chosen. A tick reads the pages that are not loaded yet first; a
 * failed read says so and chooses nothing (P-10). The host takes no other choice while `reading`, for the answer would
 * overwrite it.
 */
export function ChooseAll(props: {
  api: string;
  token: Token;
  list: CardPages;
  chosen: readonly SpecimenCard[];
  onChoose: (cards: readonly SpecimenCard[]) => void;
  reading: boolean;
  onReading: (reading: boolean) => void;
}) {
  const { api, token, list, chosen, onChoose, reading, onReading } = props;
  const [error, setError] = useState<ApiError>();
  const all = list.total !== undefined && list.total > 0 && chosen.length >= list.total;

  const row = useRef<HTMLUListElement>(null);
  const again = useRef(false);
  // "Erneut versuchen" leaves with its notice, so the row it repeats takes the focus when the read ends (US-QS-14).
  useEffect(() => {
    if (reading || !again.current) return;
    again.current = false;
    row.current?.querySelector("input")?.focus();
  }, [reading, error]);

  async function chooseAll() {
    setError(undefined);
    if (!list.hasMore) return onChoose(list.cards);
    onReading(true);
    const answer = await readAll(api, token);
    onReading(false);
    if (!answer.ok) return setError(answer.error);
    onChoose(answer.value);
  }

  function toggle() {
    if (!all) return void chooseAll();
    setError(undefined);
    onChoose([]);
  }

  function retry() {
    again.current = true;
    void chooseAll();
  }

  return (
    <TextPair>
      <ul ref={row} className={GROUP}>
        <CheckRow plain title={ui("all")} checked={all} disabled={reading} onChange={toggle} />
      </ul>
      {reading ? (
        <p role="status" className="text-sm text-muted-foreground">
          {ui("loading")}
        </p>
      ) : null}
      {error ? (
        <Banner variant="error" action={{ label: ui("retry"), onClick: retry }}>
          {ui("failed")} {refusalText(error)}
        </Banner>
      ) : null}
    </TextPair>
  );
}
