import type { CaughtSpecies } from "@pflanzendex/core";
import { newlyCaught } from "@pflanzendex/core";
import { useCallback, useEffect, useRef } from "react";
import { Button } from "@/shared/ui/button";
import { errorText } from "@/shared/lib/error-text";
import { useInvalidate, useRequest, useWriteAction } from "../../../shared/data";
import { loadSeen, markSeen } from "../seen-api";
import { Banner } from "@/shared/patterns/states/banner/banner";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../../pokedex-page/pokedex-page.de.json";
import { namedSpecies, nameInText, writtenName } from "@/shared/species-name/species-name";
import { Stack } from "@/shared/patterns/layout/stack/stack";

const ui = texts(table);

const SEEN_KEY = ["pokedex", "seen"] as const;

/**
 * The banner "Neu gefangen: …" (US-POK-12): the caught species the keeper has not seen yet, derived as caught minus
 * the seen state the server holds per account (P-01, P-04). It stays until "Als gesehen markieren" writes the seen state. On the first
 * visit (no state yet) the state is created silently with the current caught species and no banner shows. A read error
 * never breaks the page: the banner is simply absent (the page itself has its own load error handling).
 */
export function NewlyCaught(props: {
  api: string;
  token: () => Promise<string | undefined>;
  caught: readonly CaughtSpecies[];
}) {
  const { api, token, caught } = props;
  const load = useCallback((t: string) => loadSeen(api, t), [api]);
  const seen = useRequest({ queryKey: SEEN_KEY, token, load });
  const reload = useInvalidate(SEEN_KEY);
  const write = useWriteAction(token, reload);
  const created = useRef(false);

  const missing = seen.status === "ready" && seen.value === null;
  useEffect(() => {
    if (!missing || created.current) return;
    created.current = true;
    // Silent creation (US-POK-12): no message, no banner; a failure is retried at the next visit. A background write: its own
    // key, it frees no held key of the page (US-QS-03).
    void write.runSilent(
      (t, opts) =>
        markSeen(
          api,
          t,
          caught.map((c) => c.species),
          opts,
        ),
      "",
    );
  }, [missing, api, caught, write]);

  if (seen.status !== "ready" || seen.value === undefined) return null;
  const fresh = newlyCaught(caught, seen.value);
  if (fresh.length === 0) return null;
  const names = fresh.map((c) => c.species);
  // Named as a species is named everywhere: the German name leads, the scientific name is italic (SG-TYPE-08, issue 2175).
  const named = fresh.flatMap((c) => namedSpecies(c.species, c.germanName) ?? []);
  return (
    <section
      role="status"
      aria-label={ui("newlyCaught.label")}
      className="rounded-lg border border-primary p-3"
    >
      <Stack dense>
        <p className="font-semibold">
          {nameInText(ui("newlyCaught.text", { names: named.map(writtenName).join(", ") }), named)}
        </p>
        {write.error && <Banner variant="error">{errorText(write.error.code)}</Banner>}
        <Button
          variant="tinted"
          pending={write.running}
          pendingLabel={ui("newlyCaught.pending")}
          onClick={() =>
            // A seen mark: a background write with its own key, it frees no held key (US-QS-03).
            void write.runSilent((t, opts) => markSeen(api, t, names, opts), "")
          }
        >
          {ui("newlyCaught.action")}
        </Button>
      </Stack>
    </section>
  );
}
