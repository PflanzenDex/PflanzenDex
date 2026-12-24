// The fixes of one row (US-BES-18): a species chosen from the candidates, a marker for the row, a skip, and taking a skip back.
// Each fix sends the file again; the server judges the row (P-01). Every control is a button or a labelled field.
import { useState } from "react";
import type { PreviewRow } from "@pflanzendex/core";
import { texts } from "@/shared/lib/text-rules/texts";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { Button } from "@/shared/ui/button";
import { Label } from "@/shared/ui/label";
import { FormRoot } from "@/shared/ui/form";
import { Input } from "@/shared/ui/input";
import type { RowFix } from "../../../../import-api";
import table from "../../../../import-page.de.json";

const ui = texts(table);
type Row = PreviewRow;
type OnFix = (line: number, change: RowFix) => void;

/** The candidates of a name that matches no species exactly: the keeper picks one of them (US-BES-18). */
function Candidates(props: { row: Row; onFix: OnFix }) {
  const { row, onFix } = props;
  if (row.species.candidates.length === 0) return null;
  return (
    <Stack dense>
      <ControlRow>
        {row.species.candidates.map((c) => (
          <Button
            key={c.id}
            type="button"
            variant="tinted"
            size="touch"
            onClick={() => onFix(row.line, { speciesId: c.id })}
          >
            {ui("chooseSpecies", { name: c.name })}
          </Button>
        ))}
      </ControlRow>
      {row.species.more ? (
        <p className="m-0 text-sm text-muted-foreground">{ui("moreCandidates")}</p>
      ) : null}
    </Stack>
  );
}

/** The marker of the row: the field keeps its text; an empty field means no marker (US-BES-03). */
function MarkerFix(props: { row: Row; onFix: OnFix }) {
  const { row, onFix } = props;
  const [marker, setMarker] = useState(row.marker ?? "");
  const id = `import-marker-${row.line}`;
  return (
    <FormRoot onSubmit={() => onFix(row.line, { marker: marker.trim() })}>
      <Stack dense>
        <Label htmlFor={id}>{ui("markerLabel")}</Label>
        <Input
          id={id}
          value={marker}
          aria-describedby={`${id}-hint`}
          onChange={(e) => setMarker(e.target.value)}
        />
        <p id={`${id}-hint`} className="m-0 text-sm text-muted-foreground">
          {ui("markerHint")}
        </p>
        <div>
          <Button type="submit" variant="tinted" size="touch">
            {ui("markerSave")}
          </Button>
        </div>
      </Stack>
    </FormRoot>
  );
}

/** A ready row can be left out of the import (P-09); a skipped row can be taken back. */
function SkipControl(props: { row: Row; onFix: OnFix }) {
  const { row, onFix } = props;
  const skipped = row.state === "skipped";
  return (
    <div>
      <Button
        type="button"
        variant={skipped ? "tinted" : "ghost"}
        size="touch"
        onClick={() => onFix(row.line, { skip: !skipped })}
      >
        {ui(skipped ? "unskip" : "skip")}
      </Button>
    </div>
  );
}

/**
 * The fixes a row offers (US-BES-18, issue 1948): a ready row can be skipped, a skipped row taken back; a faulty row offers
 * only what exists on it, a candidate to pick and a marker field, and no skip (it is not imported anyway).
 */
export function RowFixControls(props: { row: Row; onFix: OnFix }) {
  const { row, onFix } = props;
  if (row.state === "skipped" || row.state === "ready")
    return <SkipControl row={row} onFix={onFix} />;
  const hasCandidates = row.species.candidates.length > 0;
  const needsMarker = row.reasons.some((r) => r.field === "nickname");
  if (!hasCandidates && !needsMarker) return null;
  return (
    <Stack>
      <Candidates row={row} onFix={onFix} />
      {needsMarker ? <MarkerFix row={row} onFix={onFix} /> : null}
    </Stack>
  );
}
