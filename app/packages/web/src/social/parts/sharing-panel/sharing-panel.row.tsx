import type { SpecimenRow } from "@pflanzendex/core";
import { Thumbnail } from "@/shared/lists/object-row/object-row";
import { useObjectPhoto } from "@/shared/lists/object-row/use-object-photo";
import { SwitchRow } from "@/shared/lists/switch-row/switch-row";
import { texts } from "@/shared/lib/text-rules/texts";
import type { PhotoAccess } from "@/shared/platform/browser/use-stored-photo";
import table from "../../social.de.json";

const tx = texts(table);

export type Specimen = Pick<SpecimenRow, "id" | "speciesId" | "name" | "status">;

/** Where the keeper's own photos are read from, and the address of each plant's photo (US-WAC-05). */
export type Photos = {
  readonly access: PhotoAccess;
  readonly byPlant: Readonly<Record<string, string>>;
};

/** The width of the 56 px thumbnail, so the photo switch under it lines up with the name above (SG-LIST-03). */
const Indent = () => <span aria-hidden="true" className="block w-14" />;

/**
 * One plant (US-QS-32, SG-CTRL-02, SG-LIST-03, US-SOZ-14): the row with the thumbnail, the plant's name with "mit Freunden
 * teilen" and the switch at the trailing edge, and under it the row of the photo choice. The thumbnail is the keeper's own
 * latest photo of the plant (private plants too, it is the keeper's own account), asked once the row is near the viewport
 * (NFR-12). A plant without a photo, and a photo that is not there yet or failed, keep the drawn placeholder (SG-PHOTO-02).
 *
 * The photo switch is there for every plant. On a plant that is not shared it is inactive (`aria-disabled`, so it keeps the
 * focus and the line is read with it) and one short line names why (SP-3, owner decision d-210, P-09). Its change is
 * `onSetPhotos`; the share stays as it is.
 */
export function PlantRows(props: {
  row: Specimen;
  /** The plant is shared with friends. */
  shared: boolean;
  /** `Share_Photos` of the plant; off for a plant that is not shared. */
  photoShared: boolean;
  busy: boolean;
  photos: Photos | undefined;
  onSet: (specimenId: string, share: boolean) => void;
  onSetPhotos: (specimenId: string, photos: boolean) => void;
}) {
  const { row, shared } = props;
  const path = props.photos?.byPlant[row.id];
  const [ref, src] = useObjectPhoto(path === undefined ? undefined : props.photos?.access, path);
  return (
    <div ref={ref}>
      <SwitchRow
        bare
        leading={<Thumbnail src={src} alt="" />}
        label={tx("sharing.row", { name: row.name })}
        checked={shared}
        busy={props.busy}
        onCheckedChange={(share) => props.onSet(row.id, share)}
      />
      <SwitchRow
        bare
        leading={<Indent />}
        label={tx("sharing.photo", { name: row.name })}
        {...(shared ? {} : { help: tx("sharing.photoNeedsShare") })}
        checked={shared && props.photoShared}
        busy={props.busy || !shared}
        onCheckedChange={(photos) => props.onSetPhotos(row.id, photos)}
      />
    </div>
  );
}
