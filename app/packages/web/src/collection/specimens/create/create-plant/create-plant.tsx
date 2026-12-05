import type { Species, Specimen } from "@pflanzendex/core";
import { useInvalidate } from "../../../../shared/data";
import { RequestState } from "@/shared/patterns/states/request-state/request-state";
import { useSay } from "@/shared/platform/announcer/use-say";
import { CreateWithSiblings } from "../../../collection-page/create-with-siblings/create-with-siblings";
import { CreateFormSkeleton } from "../../../collection-page/create-with-siblings/create-with-siblings.skeleton";
import { COLLECTION_KEY, useCollection, type Token } from "../../hooks/use-collection";
import { useCreate } from "../use-create";
import type { CreateFields } from "../../model/schemas";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../../../collection-page/create-with-siblings/create-with-siblings.de.json";

const ui = texts(table);

/**
 * The long form "Pflanze anlegen" for a chosen species, as the content of the create sheet (US-BES-02, US-BES-03, US-QS-32,
 * SG-SHEET-09): "Mehr Angaben" of the quick flow, and the form that the catalog and the way from a bought wish open. It reads
 * the locations of the collection (the same copy as the list behind the sheet) and the other plants of the species, saves
 * through `useCreate` and tells its caller the new specimen (US-WUN-05 links it to its wish); the caller closes the sheet and
 * opens the page of the new plant. The list behind the sheet reloads (`after`) and the result is said to the live region.
 */
export function CreatePlant(props: {
  species: Species;
  api: string;
  token: Token;
  onCreated: (specimen: Specimen) => void;
  /** What the quick flow already holds, from "Mehr Angaben": the form starts with it (see `CreateForm`). */
  start?: CreateFields | undefined;
}) {
  const { api, token } = props;
  const request = useCollection(api, token);
  const create = useCreate(api, token, props.species, {
    after: useInvalidate(COLLECTION_KEY),
    completed: props.onCreated,
    say: useSay(),
  });
  return (
    <RequestState
      status={request.status}
      {...(request.error ? { errorText: request.error.text } : {})}
      onRetry={request.retry}
      skeleton={<CreateFormSkeleton label={ui("loading")} />}
    >
      {request.value && (
        <CreateWithSiblings
          species={props.species}
          api={api}
          token={token}
          locations={request.value.locations}
          create={create}
          start={props.start}
        />
      )}
    </RequestState>
  );
}
