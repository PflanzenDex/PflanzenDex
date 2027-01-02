import { useState } from "react";
import type { Candidate } from "@pflanzendex/core";
import type { NamedSpecies } from "@/shared/species-name/species-name";
import { texts } from "@/shared/lib/text-rules/texts";
import { germanNameOf } from "@/shared/species-name/species-name";
import { entityKey, useWriteAction, type Response, type WriteOptions } from "../../shared/data";
import table from "../wishlist.de.json";

const t = texts(table);

export type Token = () => Promise<string | undefined>;
export type Hint = { text: string; nextAction: string };

/** The name a short line uses: the German name, else the scientific one (SG-TYPE-08). */
export const shortName = (w: Pick<WishToPlant, "name" | "german">): string =>
  germanNameOf(w.name, w.german) ?? w.name;

/** What names a write on a wish while it waits for the network (US-QS-30). */
const queuedName = (w: WishToPlant, action: Action): string =>
  t(
    action.startsWith("zone:") ? "queued.zone" : `queued.${action as "buy" | "discard" | "reopen"}`,
    {
      name: shortName(w),
    },
  );

/** A bought wish that becomes a plant (US-WUN-05): what the app needs to find its species and to link the specimen. */
export interface WishToPlant {
  readonly id: string;
  /** Latin or working name, the start of the species search. */
  readonly name: string;
  /** The German name, or `null` where it is unknown (P-08). */
  readonly german: string | null;
  /** "German (name)", for texts. */
  readonly title: string;
}

/** The two names a sentence about this wish carries, for `nameInText` (SG-TYPE-06). */
export const namedOf = (w: Pick<WishToPlant, "name" | "german">): NamedSpecies => ({
  scientific: w.name,
  german: w.german,
});

/** What a write on a candidate answered: the hint, and for a purchase the wish that can now become a plant. */
export interface Outcome {
  readonly hint: Hint;
  readonly toPlant: WishToPlant | null;
  /** The wish the hint names, so the page can set its scientific name in italics (issue 2175). */
  readonly name?: NamedSpecies;
  /** The write changed a setting at a control (a zone, US-WUN-01): the hint shows, but the focus stays on that control. */
  readonly keepFocus?: boolean;
}

/** What "Bild sichern" (US-WUN-04) says when the copy is stored: what happened and the next step (P-09, P-10). */
export const imageStored = (c: Candidate): Outcome => ({
  hint: { text: t("image.stored.text", { title: c.title }), nextAction: t("image.stored.next") },
  name: namedOf(c),
  toPlant: null,
});

/** The action names the repeat-guard key (US-QS-03): a set-state write carries its value, so another zone is another write. */
type Action = "buy" | "discard" | "reopen" | `zone:${string}`;

/**
 * One write on a wish (US-WUN-03, US-WUN-05): the answer of the server becomes the outcome shown (P-09, P-10), except for a
 * discard, whose result is its held row (SG-FEED-01). Resolves with whether the write worked, so a page can leave once it did.
 */
export function useWishRun(token: Token, onWritten: () => void, onRun: (id: string) => void) {
  const write = useWriteAction(token, onWritten);
  const [done, setDone] = useState<Outcome | null>(null);
  const run = async (
    c: WishToPlant,
    send: (tok: string, opts: WriteOptions) => Promise<Response<{ hint: Hint }>>,
    action: Action,
    after?: () => void,
  ): Promise<boolean> => {
    onRun(c.id);
    let ok = false;
    await write.run(
      async (tok, o) => {
        const r = await send(tok, { ...o, label: queuedName(c, action) });
        ok = r.ok;
        if (action !== "discard")
          setDone(
            r.ok
              ? {
                  hint: r.value.hint,
                  name: namedOf(c),
                  toPlant:
                    action === "buy"
                      ? { id: c.id, name: c.name, german: c.german, title: c.title }
                      : null,
                  ...(action.startsWith("zone:") ? { keepFocus: true } : {}),
                }
              : null,
          );
        return r;
      },
      "",
      entityKey("wish", c.id, action),
    );
    if (ok) after?.();
    return ok;
  };
  return { write, done, setDone, run };
}
