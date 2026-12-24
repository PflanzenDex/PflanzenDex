// The plants chosen for printing (US-BES-17), kept as cards: the choice survives a reload of the list and the printed plant
// stays exact. An address that names a plant (owner answer Q-133) has it picked until the keeper chooses, also when it is
// not on a loaded page of the list.
import { useState } from "react";
import { useSearchParams } from "react-router";
import type { SpecimenCard } from "@pflanzendex/core";
import { LABELS_PLANT_PARAM } from "@/shared/patterns/navigation/navigation/navigation";
import { useRequest } from "@/shared/data";
import { loadCard } from "../../specimens/cards/cards-api";
import { COLLECTION_KEY } from "../../specimens/hooks/use-collection";

type Token = () => Promise<string | undefined>;

export function useLabelChoice(api: string, token: Token) {
  const [params] = useSearchParams();
  const plantId = params.get(LABELS_PLANT_PARAM) ?? "";
  const named = useRequest({
    queryKey: [...COLLECTION_KEY, "card", plantId],
    token,
    enabled: plantId !== "",
    load: (t) => loadCard(api, t, plantId),
  });
  const [choice, choose] = useState<SpecimenCard[]>();
  const chosen = choice ?? (named.value ? [named.value] : []);
  const toggle = (card: SpecimenCard) =>
    choose(
      chosen.some((c) => c.id === card.id)
        ? chosen.filter((c) => c.id !== card.id)
        : [...chosen, card],
    );
  return { plantId, unread: named.error !== undefined, chosen, choose, toggle };
}
