import type { Ownership } from "@pflanzendex/core";
import type React from "react";
import { useCallback } from "react";
import { Navigate } from "react-router";
import { pushedPageAddress } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { LoadFrame } from "@/shared/patterns/states/request-state/load-frame/load-frame";
import { texts } from "@/shared/lib/text-rules/texts";
import { OWNERSHIP_KEY, loadOwnership } from "../ownership-api";
import table from "../../pokedex-page/pokedex-page.de.json";

const ui = texts(table);

/**
 * The former address of a species (`?sheet=species-<latin>`, US-POK-09): it leads to the page of that species and replaces the
 * entry. For a name the account has not caught the address stays and `children`, the page it names, says that there is no such
 * view (US-QS-32, P-10).
 */
export function OldSpeciesSheet(props: {
  api: string;
  token: () => Promise<string | undefined>;
  latin: string;
  list: string;
  children: React.ReactNode;
}) {
  const { api, token, latin, list, children } = props;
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
        if (!id) return children;
        return <Navigate to={`${pushedPageAddress("collection", "species", id)}${list}`} replace />;
      }}
    </LoadFrame>
  );
}
