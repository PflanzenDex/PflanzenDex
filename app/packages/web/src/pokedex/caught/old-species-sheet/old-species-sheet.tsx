import type { Ownership } from "@pflanzendex/core";
import { useCallback } from "react";
import { Navigate } from "react-router";
import { PATHS } from "@/shared/patterns/navigation/navigation/navigation";
import { pushedPageAddress } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { LoadFrame } from "@/shared/patterns/states/request-state/load-frame/load-frame";
import { texts } from "@/shared/lib/text-rules/texts";
import { OWNERSHIP_KEY, loadOwnership } from "../ownership-api";
import table from "../../pokedex-page/pokedex-page.de.json";

const ui = texts(table);

/**
 * The former address of a species (`?sheet=species-<latin>`, US-POK-09): it leads to the page of that species and replaces the
 * entry. A name the account has not caught leads to the list it named (`list`, the other parts of the address).
 */
export function OldSpeciesSheet(props: {
  api: string;
  token: () => Promise<string | undefined>;
  latin: string;
  list: string;
}) {
  const { api, token, latin, list } = props;
  const load = useCallback((t: string) => loadOwnership(api, t), [api]);
  return (
    <LoadFrame
      queryKey={OWNERSHIP_KEY}
      token={token}
      load={load}
      loadingText={ui("keeper.loading")}
    >
      {(ownership: Ownership) => {
        const id = ownership.caught.find((c) => c.species === latin)?.speciesId;
        const page = id ? pushedPageAddress("collection", "species", id) : PATHS.collection;
        return <Navigate to={`${page}${list}`} replace />;
      }}
    </LoadFrame>
  );
}
