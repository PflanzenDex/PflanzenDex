import { useEffect, useRef, useState } from "react";
import { GroupedList } from "@/shared/lists/grouped-list/grouped-list";
import { refusalText } from "@/shared/lib/error-text";
import { texts } from "@/shared/lib/text-rules/texts";
import { Banner } from "@/shared/patterns/states/banner/banner";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { TradeNameCard } from "./trade-names.card";
import type { TradeNameQueue } from "./use-trade-names";
import table from "./trade-names.de.json";

const t = texts(table);

/**
 * The words of the last decision. The card that had the focus is gone with it, so the focus moves to them (P-10, WCAG
 * 2.4.3).
 */
function useDone() {
  const [done, setDone] = useState<{ text: string } | null>(null);
  const ref = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (done !== null) ref.current?.focus();
  }, [done]);
  return { text: done?.text ?? null, ref, say: (text: string) => setDone({ text }) };
}

/**
 * The open trade-name proposals of the Prüfliste (US-VAR-01), each with its decision. Nothing when none is open and none was
 * just decided; a failed load says so and offers to try again.
 */
export function TradeNameSection(props: {
  api: string;
  token: () => Promise<string | undefined>;
  queue: TradeNameQueue;
  now: number;
}) {
  const { queue } = props;
  const done = useDone();
  if (!queue.error && done.text === null && queue.entries.length === 0) return null;
  return (
    <Stack>
      {done.text !== null && (
        <p
          ref={done.ref}
          tabIndex={-1}
          className="m-0 rounded-card border border-border p-3 text-sm"
        >
          {done.text}
        </p>
      )}
      {queue.error && (
        <Banner variant="error" action={{ label: t("retry"), onClick: queue.retry }}>
          <p>{t("failed")}</p>
          <p>{refusalText(queue.error)}</p>
        </Banner>
      )}
      {queue.entries.length > 0 && (
        <GroupedList label={t("section")} free>
          <Stack as="ul">
            {queue.entries.map((proposal) => (
              <li key={proposal.id}>
                <TradeNameCard
                  api={props.api}
                  token={props.token}
                  proposal={proposal}
                  now={props.now}
                  onDone={done.say}
                />
              </li>
            ))}
          </Stack>
        </GroupedList>
      )}
    </Stack>
  );
}
