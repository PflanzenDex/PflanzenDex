// The first step of the CSV import (US-BES-18, FR-BES-26): the file, the template and what its columns mean. Nothing is
// written here; "Vorschau ansehen" asks the server for the preview.
import { useEffect, useRef } from "react";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { TextList } from "@/shared/patterns/layout/text-list/text-list";
import { Button } from "@/shared/ui/button";
import { Label } from "@/shared/ui/label";
import { MoreHelp } from "@/shared/ui/more-help";
import { FileField } from "@/shared/ui/input.file-field";
import { texts } from "@/shared/lib/text-rules/texts";
import { focusIt } from "@/shared/platform/routing/route-focus/view-start";
import { downloadFile, templateBlob } from "../../import-api";
import type { ImportFlow } from "../../import-flow";
import { FailureNote } from "../failure-note/failure-note";
import table from "../../import-page.de.json";

const ui = texts(table);
const FILE_ID = "import-file";
const FILE_LABEL_ID = `${FILE_ID}-label`;

/**
 * What the columns of the template mean, in their order, and the limits of one file (FR-BES-26). One line shows; the rest
 * opens behind "Mehr erfahren", so the step fits one screen (US-QS-15: help text holds one line).
 */
function Columns() {
  return (
    <MoreHelp
      more={
        <Stack dense>
          <p className="m-0">{ui("columnsHead")}</p>
          <TextList kind="bulleted">
            <li>{ui("columnSpecies")}</li>
            <li>{ui("columnNickname")}</li>
            <li>{ui("columnLocation")}</li>
            <li>{ui("columnPurchase")}</li>
            <li>{ui("columnNotes")}</li>
          </TextList>
          <p className="m-0">{ui("columnsOlder")}</p>
          <p className="m-0">{ui("limits")}</p>
        </Stack>
      }
    >
      {ui("columnsShort")}
    </MoreHelp>
  );
}

/** A refused file belongs to its field (SG-FORM-05): the message stands under it, as a field error does. */
function FileRefusal(props: { text: string }) {
  return (
    <p role="alert" className="m-0 text-sm font-semibold text-destructive">
      {props.text}
    </p>
  );
}

/** The first step: pick a file, see the template, ask for the preview (P-09: the hint says what is missing). */
export function ChooseStep(props: { view: ImportFlow; moved: boolean }) {
  const { view, moved } = props;
  const { flow } = view;
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (moved && heading.current) focusIt(heading.current);
  }, [moved]);
  const picked = flow.file !== null;
  const hint = !picked ? ui("chooseNeedFile") : flow.busy ? ui("reviewing") : "";
  return (
    // No min-h-0: at a larger text size the step grows with its content and scrolls in the frame (issue 1113).
    <section className="min-w-0 flex-1">
      <Stack>
        <h2 ref={heading} tabIndex={-1} className="text-base font-semibold">
          {ui("chooseHeading")}
        </h2>
        <Stack dense>
          <Label id={FILE_LABEL_ID} htmlFor={FILE_ID}>
            {ui("fileLabel")}
          </Label>
          <FileField
            id={FILE_ID}
            groupLabelledBy={FILE_LABEL_ID}
            accept=".csv,text/csv"
            onChange={(e) => void view.choose(e.target.files?.[0])}
          />
          {flow.fileError ? <FileRefusal text={flow.fileError} /> : null}
        </Stack>
        <div>
          <Button
            type="button"
            variant="tinted"
            onClick={() => downloadFile(templateBlob(), ui("templateName"))}
          >
            {ui("template")}
          </Button>
        </div>
        <Columns />
        {flow.failure ? <FailureNote error={flow.failure} onRetry={view.retry} /> : null}
        <Stack dense>
          <Button
            type="button"
            pending={flow.busy}
            disabled={!picked || flow.busy}
            aria-describedby="import-review-hint"
            needsNetwork
            onClick={view.review}
          >
            {ui("chooseReview")}
          </Button>
          <p id="import-review-hint" className="m-0 text-sm text-muted-foreground">
            {hint}
          </p>
        </Stack>
      </Stack>
    </section>
  );
}
