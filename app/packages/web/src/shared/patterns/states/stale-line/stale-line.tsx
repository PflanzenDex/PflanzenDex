import { useCallback, useState, type ReactNode } from "react";
import { currentTimeZone, todayLocal } from "@/shared/data/time-zone";
import { summaryDate } from "@/shared/lib/format";
import { texts } from "@/shared/lib/text-rules/texts";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { StaleCopyContext, type Register } from "@/shared/request/stale-copy";
import table from "./stale-line.de.json";

const t = texts(table);

const timeOfDay = (at: number): string =>
  new Intl.DateTimeFormat("de-DE", {
    timeZone: currentTimeZone(),
    hour: "2-digit",
    minute: "2-digit",
  }).format(at);

/**
 * The content of a page under one line that says from when its stored data is, while it shows any (US-QS-30, SG-STATE-05,
 * P-08): the oldest copy on screen, in the keeper's time zone. It is no live region: the offline note already says the state.
 */
export function StaleScope({ children }: { children: ReactNode }) {
  const [copies, setCopies] = useState<readonly { at: number }[]>([]);
  const register = useCallback<Register>((at) => {
    const copy = { at };
    setCopies((all) => [...all, copy]);
    return () => setCopies((all) => all.filter((other) => other !== copy));
  }, []);
  const oldest = Math.min(...copies.map((copy) => copy.at));
  return (
    <StaleCopyContext value={register}>
      {/* The same parts with and without the line, so the page is not mounted again when a copy appears. */}
      <Stack>
        {copies.length > 0 ? (
          <p className="mx-auto w-full max-w-180 text-sm text-muted-foreground">
            {t("stale.asOf", {
              date: summaryDate(todayLocal(new Date(oldest)), todayLocal()),
              time: timeOfDay(oldest),
            })}
          </p>
        ) : null}
        <div>{children}</div>
      </Stack>
    </StaleCopyContext>
  );
}
