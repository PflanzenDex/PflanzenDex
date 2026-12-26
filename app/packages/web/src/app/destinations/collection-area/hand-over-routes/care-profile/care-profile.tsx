import { Suspense } from "react";
import { CareProfileSection, CareProfileSectionSkeleton } from "@/collection";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "./care-profile.de.json";

const t = texts(table);
type Token = () => Promise<string | undefined>;

/**
 * The content of the page of my care profile of a species (US-BES-09, US-QS-32); the app wires `collection` into `catalog`,
 * whose page carries the title and the way back.
 */
export const careProfile = (api: string, token: Token) =>
  function CareProfile(speciesId: string, onCancel: () => void) {
    return (
      // At once: the keeper opened a page for it (DS-57), so the page never shrinks while the profile loads.
      <Suspense fallback={<CareProfileSectionSkeleton label={t("careProfile.loading")} />}>
        <CareProfileSection api={api} token={token} speciesId={speciesId} onCancel={onCancel} />
      </Suspense>
    );
  };
