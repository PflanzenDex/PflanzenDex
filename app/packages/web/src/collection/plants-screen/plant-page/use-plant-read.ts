import type { SpecimenCard } from "@pflanzendex/core";
import { useRequest } from "../../../shared/data";
import { loadCard } from "../../specimens/cards/cards-api";
import { COLLECTION_KEY } from "../../specimens/hooks/use-collection";
import type { LayerProps } from "../plant-layers/layer-ids";

/**
 * The plant a page names, also when it is not in the loaded plants (a direct link, FR-BES-23): it is read by its ID, and a
 * plant that does not exist answers with its error: `specimen.not_found` is the page "Diese Pflanze gibt es nicht in deiner
 * Sammlung", any other error is shown with a retry (P-10, SG-NAV-09).
 */
export function usePlantRead(props: Pick<LayerProps, "cards" | "photoAccess">, id: string) {
  const loaded: SpecimenCard | undefined = props.cards.find((c) => c.id === id);
  const direct = useRequest({
    queryKey: [...COLLECTION_KEY, "card", id],
    token: props.photoAccess.token,
    enabled: loaded === undefined,
    load: (token) => loadCard(props.photoAccess.api, token, id),
  });
  return { card: loaded ?? direct.value, direct };
}
