// The preview of the CSV import (US-BES-18): the counts, the locations that will be created, the markers the file still
// needs, every row with its state and reasons (the faulty rows first), and the one filled action. Nothing is written before
// "importieren".
import { useLayoutEffect, useMemo, useRef } from "react";
import type { ImportPreview } from "@pflanzendex/core";
import { Button } from "@/shared/ui/button.with-write";
import { ScrollEntries } from "@/shared/patterns/responsive/entry-list/paging/scroll-entries/scroll-entries";
import { useRowPageSize } from "@/shared/patterns/responsive/entry-list/row-page-size";
import { MetaLine } from "@/shared/patterns/layout/meta-line/meta-line";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { TextList } from "@/shared/patterns/layout/text-list/text-list";
import { TextPair } from "@/shared/patterns/layout/text-pair/text-pair";
import { plurals, texts } from "@/shared/lib/text-rules/texts";
import { focusIt } from "@/shared/platform/routing/route-focus/view-start";
import type { ImportFlow } from "../../import-flow";
import type { MarkerAnswer, RowFix } from "../../import-api";
import { faultyFirst } from "../../import-rows";
import { FailureNote } from "../failure-note/failure-note";
import { MarkerAnswers } from "./marker-answers/marker-answers";
import { PreviewRow, rowId } from "./preview-row/preview-row";
import table from "../../import-page.de.json";

const ui = texts(table);
const plural = plurals(table);
type Counts = ImportPreview["counts"];

/** The four counts of the file, each a plain fact (P-08, P-10). */
function Counts(props: { counts: Counts }) {
  const c = props.counts;
  const items = [
    ui("countReady", { count: c.ready }),
    ui("countFlagged", { count: c.flagged }),
    ui("countAlready", { count: c.alreadyThere }),
    ui("countSkipped", { count: c.skipped }),
  ];
  return (
    <div className="text-sm font-semibold">
      <MetaLine as="ul">
        {items.map((item) => (
          <li key={item} className="list-none">
            {item}
          </li>
        ))}
      </MetaLine>
    </div>
  );
}

/** What the next step is (P-09): what keeps the one filled action from working, and what stays out of the import. */
function Hints(props: { counts: Counts; markers: number }) {
  const { counts, markers } = props;
  return (
    <div className="text-sm text-muted-foreground">
      <TextPair>
        {counts.ready === 0 ? <p className="m-0">{ui("hintNothingReady")}</p> : null}
        {markers > 0 ? <p className="m-0">{ui("hintMarkers")}</p> : null}
        {counts.flagged > 0 ? (
          <p className="m-0">{plural.counted("hintFlagged", counts.flagged)}</p>
        ) : null}
      </TextPair>
    </div>
  );
}

/** "n Pflanzen importieren": the one filled action; the server takes only the ready rows (US-BES-18). */
function ImportAction(props: { view: ImportFlow; counts: Counts; markers: number }) {
  const { view, counts } = props;
  const busy = view.flow.busy;
  return (
    <Stack>
      <Hints counts={counts} markers={props.markers} />
      <Button
        type="button"
        writing={busy}
        disabled={counts.ready === 0}
        needsNetwork
        onClick={() => void view.confirm()}
      >
        {counts.ready === 1 ? ui("importOne") : ui("importMany", { count: counts.ready })}
      </Button>
      <div>
        <Button type="button" variant="plain" onClick={view.back}>
          {ui("changeFile")}
        </Button>
      </div>
    </Stack>
  );
}

/**
 * The row the keeper fixed keeps the focus (US-QS-10). A fixed row can change its place, because the faulty rows come first,
 * and a browser drops the focus of an element that is moved in the page: so the focus goes back to the row when the new
 * answer is in. The returned ref holds the line to follow; it is cleared once the answer has been used.
 */
function useFixedRowFocus(preview: ImportPreview | null) {
  const line = useRef<number | null>(null);
  useLayoutEffect(() => {
    const row = line.current === null ? null : document.getElementById(rowId(line.current));
    line.current = null;
    if (row && !row.contains(document.activeElement)) focusIt(row);
  }, [preview]);
  return line;
}

/** The preview step: the answer of the server to the file and the fixes so far. */
export function PreviewStep(props: { view: ImportFlow; moved: boolean }) {
  const { view, moved } = props;
  const { flow } = view;
  const heading = useRef<HTMLHeadingElement>(null);
  const rows = useRowPageSize();
  // A layout effect: the heading takes the focus in the commit of the arrival (SC 2.4.3), before anything reads the page.
  useLayoutEffect(() => {
    if (moved && heading.current) focusIt(heading.current);
  }, [moved]);
  const preview = flow.preview;
  // The faulty rows first; the order is kept while the preview is the same, so the list does not start again on a render.
  const ordered = useMemo(() => faultyFirst(preview?.rows ?? []), [preview]);
  const fixed = useFixedRowFocus(preview);
  // The keeper's control moves the focus to its row first, so the focus is not lost when the row changes (US-QS-10).
  const fixRow = (line: number, change: RowFix) => {
    const row = document.getElementById(rowId(line));
    if (row) focusIt(row);
    fixed.current = line;
    view.fix(line, change);
  };
  // A marker answer is not a fix of a row: it must not pull the focus back to a row whose fix failed.
  const answer = (a: MarkerAnswer) => {
    fixed.current = null;
    view.answer(a);
  };
  if (preview === null) return null;
  return (
    <section className="min-w-0 flex-1">
      <Stack>
        <h2 ref={heading} tabIndex={-1} className="text-base font-semibold">
          {ui("previewHeading")}
        </h2>
        <Counts counts={preview.counts} />
        {preview.newLocations.length > 0 ? (
          <div className="text-sm">
            <TextList kind="bulleted">
              {preview.newLocations.map((name) => (
                <li key={name}>{ui("newLocation", { name })}</li>
              ))}
            </TextList>
          </div>
        ) : null}
        {flow.notice ? (
          <p role="status" className="m-0 text-sm">
            {flow.notice}
          </p>
        ) : null}
        {flow.failure ? <FailureNote error={flow.failure} onRetry={view.retry} /> : null}
        <MarkerAnswers requests={preview.markers} onAnswer={answer} />
        <ScrollEntries
          items={ordered}
          pageSize={rows}
          label={ui("rowsLabel")}
          getKey={(row) => row.line}
          renderItem={(row) => <PreviewRow row={row} onFix={fixRow} />}
        />
        <ImportAction view={view} counts={preview.counts} markers={preview.markers.length} />
      </Stack>
    </section>
  );
}
