// The markers the file needs for existing specimens (US-BES-03, US-BES-18): one field per specimen that has none yet. The
// answer goes to the server as a new preview; a specimen with an answer leaves this list.
import { useState } from "react";
import type { MarkerRequest } from "@pflanzendex/core";
import { texts } from "@/shared/lib/text-rules/texts";
import { namedSpecies, nameInText, type NamedSpecies } from "@/shared/species-name/species-name";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { Button } from "@/shared/ui/button";
import { Label } from "@/shared/ui/label";
import { FormRoot } from "@/shared/ui/form";
import { Input } from "@/shared/ui/input";
import type { MarkerAnswer } from "../../../import-api";
import table from "../../../import-page.de.json";

const ui = texts(table);

/** One specimen without a marker: its field and its own "Kennzeichen übernehmen" (a blank answer is not sent). */
function AnswerField(props: {
  speciesId: string;
  missing: { readonly id: string; readonly name: string };
  species: NamedSpecies | undefined;
  onAnswer: (a: MarkerAnswer) => void;
}) {
  const { speciesId, missing } = props;
  const [marker, setMarker] = useState("");
  const id = `import-answer-${missing.id}`;
  const text = marker.trim();
  return (
    <FormRoot
      onSubmit={() => {
        if (text !== "") props.onAnswer({ specimenId: missing.id, speciesId, marker: text });
      }}
    >
      <Stack dense>
        <Label htmlFor={id}>
          {nameInText(ui("markerFor", { name: missing.name }), props.species)}
        </Label>
        <Input id={id} value={marker} onChange={(e) => setMarker(e.target.value)} />
        <div>
          <Button type="submit" variant="tinted" size="touch" disabled={text === ""}>
            {ui("markerSave")}
          </Button>
        </div>
      </Stack>
    </FormRoot>
  );
}

export function MarkerAnswers(props: {
  requests: readonly MarkerRequest[];
  onAnswer: (a: MarkerAnswer) => void;
}) {
  if (props.requests.length === 0) return null;
  return (
    <section className="rounded-control border border-border p-3">
      <Stack>
        <h3 className="m-0 text-base font-semibold">{ui("markersHeading")}</h3>
        <p className="m-0 text-sm">{ui("markersText")}</p>
        {props.requests.map((request) => {
          const species = namedSpecies(request.speciesLatinName, request.speciesName);
          return (
            <Stack key={request.speciesId}>
              <p className="m-0 text-sm font-semibold">
                {nameInText(ui("markersSpecies", { species: request.speciesName }), species)}
              </p>
              {request.missing.map((missing) => (
                <AnswerField
                  key={missing.id}
                  speciesId={request.speciesId}
                  missing={missing}
                  species={species}
                  onAnswer={props.onAnswer}
                />
              ))}
            </Stack>
          );
        })}
      </Stack>
    </section>
  );
}
