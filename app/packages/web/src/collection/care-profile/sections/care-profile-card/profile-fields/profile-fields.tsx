import type { Control } from "react-hook-form";
import type { CareProfileChanges, CareProfileEntry } from "@pflanzendex/core";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import type { CareProfileFields } from "../../../../specimens/model/schemas";
import {
  Days,
  Dormancy,
  Hints,
  Places,
  type Lists,
} from "../../care-profile-sections/care-profile-sections";

/** What every field of the profile gets: the entry, the form, the reset of a field to the catalog and the busy state. */
export type ProfileShared = {
  entry: CareProfileEntry;
  control: Control<CareProfileFields>;
  reset: (changes: CareProfileChanges, label: string) => void;
  busy: boolean;
};

/**
 * The fields of the care profile in the order of the form (US-BES-09): the locations, the zone, the dormancy period, the
 * watering and the hints, all there at once. A form is no list: it has no pages, no end marker, no grid keys and no position
 * in the address (US-QS-15, SG-FORM-01, issue 2418).
 */
export function ProfileFields({ shared, lists }: { shared: ProfileShared; lists: Lists }) {
  return (
    <Stack>
      <Places {...shared} lists={lists} />
      <Dormancy {...shared} />
      <Days {...shared} />
      <Hints {...shared} />
    </Stack>
  );
}
