import { MemoryRouter } from "react-router";
import { vi } from "vitest";
import type { Species, Specimen } from "@pflanzendex/core";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import { CreatePlant } from "./create-plant";

/**
 * The long form "Pflanze anlegen" as the content of the create sheet, without the sheet around it (US-QS-32, SG-SHEET-09): its
 * button "Anlegen" is a plain row under the fields. The result is said to the shared live region, so it sits in its announcer.
 */
export const createPage = (species: Species, onCreated: (s: Specimen) => void = vi.fn()) => (
  <AnnouncerProvider>
    <MemoryRouter>
      <CreatePlant
        species={species}
        api="http://api"
        token={async () => "tok"}
        onCreated={onCreated}
      />
    </MemoryRouter>
  </AnnouncerProvider>
);
