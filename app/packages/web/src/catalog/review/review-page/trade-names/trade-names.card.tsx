import { useId, useState } from "react";
import type { CorrectionEntry } from "@pflanzendex/core";
import { refusalText } from "@/shared/lib/error-text";
import { texts } from "@/shared/lib/text-rules/texts";
import { Banner } from "@/shared/patterns/states/banner/banner";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { TextPair } from "@/shared/patterns/layout/text-pair/text-pair";
import { useSay } from "@/shared/platform/announcer/use-say";
import { nameInText, namedSpecies, SCIENTIFIC } from "@/shared/species-name/species-name";
import { Button } from "@/shared/ui/button.with-write";
import { entityKey, useInvalidate, useWriteAction } from "../../../../shared/data";
import { ReasonField } from "../../review-case/case-decide/case-decide";
import { REVIEW_KEY } from "../../review-case/use-case-actions";
import { ageText, nameOrUnknown } from "../../review-text";
import { decideCorrection } from "./trade-names-api";
import table from "./trade-names.de.json";

const t = texts(table);

export interface TradeNameCardProps {
  api: string;
  token: () => Promise<string | undefined>;
  proposal: CorrectionEntry;
  now: number;
  /** Takes the words of an accepted decision, because the card leaves the list with it. */
  onDone: (text: string) => void;
}

/** One fact with its name above it, in the text of the proposer (line breaks kept). */
function Fact({ name, children }: { name: string; children: string }) {
  return (
    <TextPair>
      <p className="m-0 text-sm text-muted-foreground">{name}</p>
      <p className="m-0 whitespace-pre-line [overflow-wrap:anywhere]">{children}</p>
    </TextPair>
  );
}

/** What the reviewer reads before deciding: the name, the entry and its age, where the name is known from, who holds it. */
function Facts({
  proposal,
  titleId,
  now,
}: {
  proposal: CorrectionEntry;
  titleId: string;
  now: number;
}) {
  const holders = proposal.duplicates.map((d) => d.latinName);
  return (
    <>
      <TextPair>
        <h3 id={titleId} className="m-0 text-base font-semibold [overflow-wrap:anywhere]">
          {nameOrUnknown(proposal.proposedValue)}
        </h3>
        <p className="m-0 text-sm text-muted-foreground">
          <i className={SCIENTIFIC}>{proposal.latinName}</i> · {ageText(proposal.createdAt, now)}
        </p>
      </TextPair>
      <Fact name={t("reason")}>{proposal.reason}</Fact>
      {proposal.source && <Fact name={t("source")}>{proposal.source}</Fact>}
      {holders.length > 0 && (
        <Banner variant="warning">
          {nameInText(
            t("duplicates", { names: holders.join(", ") }),
            holders.flatMap((name) => namedSpecies(name, null) ?? []),
          )}
        </Banner>
      )}
    </>
  );
}

/** The two decisions of a proposal, one write at a time (US-QS-03); a refusal stays here (SG-FEED-01). */
function useDecision({ api, token, proposal, onDone }: TradeNameCardProps) {
  const action = useWriteAction(token, useInvalidate(REVIEW_KEY), useSay());
  const decide = (reason?: string) => {
    const done = t(reason === undefined ? "done.approved" : "done.rejected", {
      name: nameOrUnknown(proposal.proposedValue),
    });
    void action.run(
      async (tok, options) => {
        const decision = { id: proposal.id, ...(reason === undefined ? {} : { reason }) };
        const r = await decideCorrection(api, tok, decision, options);
        if (r.ok) onDone(done);
        return r;
      },
      done,
      entityKey("correction", proposal.id, reason === undefined ? "accept" : "reject"),
    );
  };
  return { ...action, decide };
}

/**
 * One open trade-name proposal with its decision (US-VAR-01). "Zurückweisen" needs a reason, which the proposer sees. No
 * button is filled, because every card of the list has its own (SG-BTN-02).
 */
export function TradeNameCard(props: TradeNameCardProps) {
  const titleId = useId();
  const [reason, setReason] = useState("");
  const { running, error, decide } = useDecision(props);
  return (
    <article aria-labelledby={titleId} className="min-w-0 rounded-card bg-card p-3">
      <Stack>
        <Facts proposal={props.proposal} titleId={titleId} now={props.now} />
        <ReasonField value={reason} onChange={setReason} />
        {error && (
          <Banner variant="error" onDismiss={error.dismiss}>
            {refusalText(error)}
          </Banner>
        )}
        <ControlRow>
          <Button
            type="button"
            variant="tinted"
            size="touch"
            writing={running}
            onClick={() => decide()}
          >
            {t("approve")}
          </Button>
          <Button
            type="button"
            variant="plain"
            size="touch"
            disabled={reason.trim() === ""}
            writing={running}
            onClick={() => decide(reason.trim())}
          >
            {t("reject")}
          </Button>
        </ControlRow>
      </Stack>
    </article>
  );
}
