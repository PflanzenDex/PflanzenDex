import type { LightLocation, Species } from "@pflanzendex/core";
import { RequestState } from "@/shared/patterns/states/request-state/request-state";
import { CreateForm } from "../../specimens/create/create-form/create-form";
import { useSiblings } from "../../specimens/cards/use-card-pages";
import type { Token } from "../../specimens/hooks/use-collection";
import type { CreateFields } from "../../specimens/model/schemas";
import type { useCreate } from "../../specimens/create/use-create";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "./create-with-siblings.de.json";
import { CreateFormSkeleton } from "./create-with-siblings.skeleton";

const ui = texts(table);

/**
 * The create form of a chosen species. The other plants of the species (US-BES-03) are read to the end first, because the
 * marker rule needs every one of them; a failed read is shown with its retry, never a form that guesses (P-10).
 */
export function CreateWithSiblings(p: {
  species: Species;
  api: string;
  token: Token;
  locations: readonly LightLocation[];
  create: ReturnType<typeof useCreate>;
  /** What the quick flow already holds, from "Mehr Angaben". */
  start?: CreateFields | undefined;
}) {
  const siblings = useSiblings(p.api, p.token, p.species.id);
  return (
    <RequestState
      status={siblings.status}
      {...(siblings.error ? { errorText: siblings.error.text } : {})}
      onRetry={siblings.retry}
      skeleton={<CreateFormSkeleton label={ui("loading")} />}
    >
      {siblings.value && (
        <CreateForm
          species={p.species}
          siblings={siblings.value}
          locations={p.locations}
          zones={p.create.zones}
          onSend={p.create.send}
          onDismissRefusal={p.create.dismissRefusal}
          {...(p.start ? { start: p.start } : {})}
        />
      )}
    </RequestState>
  );
}
