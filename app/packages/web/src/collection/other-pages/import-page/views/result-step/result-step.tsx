// The result of the CSV import (US-BES-18, P-10): every row of the file in one count, the faulty rows with their reasons and
// as a file to correct, the locations that still lack a light zone, and the next steps.
import { useEffect, useRef } from "react";
import { Link } from "react-router";
import { faultyRowsCsv } from "@pflanzendex/core";
import { texts } from "@/shared/lib/text-rules/texts";
import { metaParts } from "@/shared/lists/grouped-list/row-parts/row-parts.meta";
import { PATHS, todayAddress } from "@/shared/patterns/navigation/navigation/navigation";
import { ScrollEntries } from "@/shared/patterns/responsive/entry-list/paging/scroll-entries/scroll-entries";
import { useRowPageSize } from "@/shared/patterns/responsive/entry-list/row-page-size";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { Button, buttonVariants } from "@/shared/ui/button";
import { focusIt } from "@/shared/platform/routing/route-focus/view-start";
import { downloadFile, faultyBlob } from "../../import-api";
import type { ImportFlow } from "../../import-flow";
import { summaryOf, type Outcome, type Summary } from "../../import-rows";
import table from "../../import-page.de.json";

const ui = texts(table);
const FAULTY_TITLE = "import-faulty-title";

/** One line of the result as text: the fact of a faulty row, the name of a created one, a row that was there already. */
function textOf(outcome: Outcome): string {
  if (outcome.kind === "faulty") return ui("faultyRow", { line: outcome.line, fact: outcome.fact });
  if (outcome.kind === "created")
    return ui("createdRow", { line: outcome.line, name: outcome.name });
  return ui("skippedRow", { line: outcome.line });
}

/** The four counts of the result in one line; they break between them and not inside one (`metaParts`, SG-TYPE-05, issue 2675). */
function ResultCounts(props: { counts: Summary["counts"] }) {
  const { created, alreadyThere, skipped, faulty } = props.counts;
  return (
    <p className="m-0 text-sm font-semibold">
      {metaParts(
        [
          ui("resultCreated", { count: created }),
          ui("resultAlready", { count: alreadyThere }),
          ui("resultSkipped", { count: skipped }),
          ui("resultFaulty", { count: faulty }),
        ].join(" · "),
      )}
    </p>
  );
}

/** The faulty rows: why they were not imported, and the file of them to correct and import again (P-09, issue 1948). */
function FaultyRows(props: { csv: string; lines: readonly number[] }) {
  const { csv, lines } = props;
  return (
    <section aria-labelledby={FAULTY_TITLE}>
      <Stack dense>
        <h3 id={FAULTY_TITLE} className="text-base font-semibold">
          {ui("faultyHeading")}
        </h3>
        <p className="m-0 text-sm">{ui("faultyLead")}</p>
        <div>
          <Button
            type="button"
            variant="tinted"
            onClick={() => downloadFile(faultyBlob(faultyRowsCsv(csv, lines)), ui("faultyName"))}
          >
            {ui("faultyDownload")}
          </Button>
        </div>
      </Stack>
    </section>
  );
}

/** The result step: what the import did to every row, and where to go next (P-09). */
export function ResultStep(props: { view: ImportFlow; moved: boolean }) {
  const { view, moved } = props;
  const { result, preview, file } = view.flow;
  const heading = useRef<HTMLHeadingElement>(null);
  const rows = useRowPageSize();
  useEffect(() => {
    if (moved && heading.current) focusIt(heading.current);
  }, [moved]);
  if (result === null) return null;
  const { counts, outcomes } = summaryOf(preview?.rows ?? [], result);
  const faultyLines = outcomes.flatMap((o) => (o.kind === "faulty" ? [o.line] : []));
  return (
    // No min-h-0: the step grows with its content and the list pages inside the frame (issue 1113).
    <section className="min-w-0 flex-1">
      <Stack>
        <h2 ref={heading} tabIndex={-1} className="text-base font-semibold">
          {ui("resultHeading")}
        </h2>
        <ResultCounts counts={counts} />
        {result.created.length === 0 ? <p className="m-0 text-sm">{ui("resultNone")}</p> : null}
        {result.locationsCreated.length > 0 ? (
          <div className="text-sm">
            <Stack dense>
              <p className="m-0">
                {ui("locations", { names: result.locationsCreated.join(", ") })}
              </p>
              <p className="m-0">
                <Link to={todayAddress("hints")} className="underline">
                  {ui("locationsHint")}
                </Link>
              </p>
            </Stack>
          </div>
        ) : null}
        {result.unusedMarkers.length > 0 ? (
          <p className="m-0 text-sm">
            {ui("markersUnused", { count: result.unusedMarkers.length })}
          </p>
        ) : null}
        {faultyLines.length > 0 ? <FaultyRows csv={file?.text ?? ""} lines={faultyLines} /> : null}
        {outcomes.length > 0 ? (
          <ScrollEntries
            items={outcomes}
            pageSize={rows}
            label={ui("resultList")}
            getKey={(o) => `${o.kind}-${o.line}`}
            renderItem={(o) => <p className="m-0 text-sm">{textOf(o)}</p>}
          />
        ) : null}
        <ControlRow stack>
          <Link to={PATHS.collection} className={buttonVariants()}>
            {ui("toCollection")}
          </Link>
          <Button type="button" variant="tinted" onClick={view.again}>
            {ui("importAnother")}
          </Button>
        </ControlRow>
      </Stack>
    </section>
  );
}
