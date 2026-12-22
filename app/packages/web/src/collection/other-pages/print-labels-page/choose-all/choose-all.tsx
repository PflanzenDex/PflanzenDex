// The first row of the picker on the label page (US-BES-17): "Alle auswählen" picks every active plant, also those of
// pages that are not loaded yet; unticking it clears the choice.
import { useState } from "react";
import type { SpecimenCard } from "@pflanzendex/core";
import { CheckRow } from "@/shared/lists/check-row/check-row";
import { refusalText } from "@/shared/lib/error-text";
import { texts } from "@/shared/lib/text-rules/texts";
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
 * failed read says so and chooses nothing (P-10).
 */
export function ChooseAll(props: {
  api: string;
  token: Token;
  list: CardPages;
  chosen: readonly SpecimenCard[];
  onChoose: (cards: readonly SpecimenCard[]) => void;
}) {
  const { api, token, list, chosen, onChoose } = props;
  const [load, setLoad] = useState<{ pending: boolean; error?: ApiError }>({ pending: false });
  const all = list.total !== undefined && list.total > 0 && chosen.length >= list.total;

  async function toggle() {
    setLoad({ pending: false });
    if (all) return onChoose([]);
    if (!list.hasMore) return onChoose(list.cards);
    setLoad({ pending: true });
    const answer = await readAll(api, token);
    if (!answer.ok) return setLoad({ pending: false, error: answer.error });
    setLoad({ pending: false });
    onChoose(answer.value);
  }

  return (
    <div className="flex flex-col gap-1">
      <ul className="m-0 list-none border-b border-border p-0 pb-1">
        <CheckRow
          plain
          title={ui("all")}
          checked={all}
          disabled={load.pending}
          onChange={() => void toggle()}
        />
      </ul>
      {load.pending ? (
        <p role="status" className="text-sm text-muted-foreground">
          {ui("loading")}
        </p>
      ) : null}
      {load.error ? (
        <p role="alert" className="rounded-lg border border-destructive p-2 text-sm">
          {ui("failed")} {refusalText(load.error)}
        </p>
      ) : null}
    </div>
  );
}
