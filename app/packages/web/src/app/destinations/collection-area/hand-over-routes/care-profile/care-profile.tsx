import type { Species } from "@pflanzendex/core";
import { CareProfileSection, CareProfileSectionSkeleton } from "@/collection";
import { AreaSection } from "../../../area-parts/area-section/area-section";
import { texts } from "@/shared/lib/text-rules/texts";
import { DelayedSkeleton } from "@/shared/ui/skeleton.delayed";
import table from "./care-profile.de.json";

const t = texts(table);
type Token = () => Promise<string | undefined>;

/** My care profile is a section of the species profile (US-BES-09, US-QS-14); the app wires `collection` into `catalog`. */
export const careProfile = (api: string, token: Token) =>
  function CareProfile(species: Species) {
    return (
      <AreaSection
        anchor="pflegeprofil"
        title={t("careProfile.title")}
        skeleton={
          <DelayedSkeleton>
            <CareProfileSectionSkeleton label={t("careProfile.loading")} />
          </DelayedSkeleton>
        }
      >
        <CareProfileSection api={api} token={token} speciesId={species.id} />
      </AreaSection>
    );
  };
