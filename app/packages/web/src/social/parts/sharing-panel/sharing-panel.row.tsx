import type { ReactNode } from "react";
import type { SpecimenRow } from "@pflanzendex/core";
import { HAIRLINE } from "@/shared/lists/grouped-list/group-classes";
import { Thumbnail } from "@/shared/lists/object-row/object-row";
import { useObjectPhoto } from "@/shared/lists/object-row/use-object-photo";
import { SwitchRow } from "@/shared/lists/switch-row/switch-row";
import { cn } from "@/shared/lib/utils";
import { texts } from "@/shared/lib/text-rules/texts";
import type { PhotoAccess } from "@/shared/platform/browser/use-stored-photo";
import { plantNameText } from "@/shared/species-name/species-name";
import type { PlantFacts } from "../../api/plant-photos-api";
import table from "../../social.de.json";

const tx = texts(table);

export type Specimen = Pick<SpecimenRow, "id" | "speciesId" | "name" | "status">;

/** Where the keeper's own photos are read from, and the address of each plant's photo (US-WAC-05). */
export type Photos = {
  readonly access: PhotoAccess;
  readonly byPlant: Readonly<Record<string, string>>;
  /** The species and the place of each plant; a plant that is not in it has no second line yet. */
  readonly facts?: Readonly<Record<string, PlantFacts>>;
};

/** The width of the 56 px thumbnail, so the photo switch under it lines up with the name above (SG-LIST-03). */
const Indent = () => <span aria-hidden="true" className="block w-14" />;

/** The second line of a plant: its species and its place, each "unbekannt" where it is not known (P-08). */
function metaOf(facts: PlantFacts | undefined): ReactNode {
  if (facts === undefined) return undefined;
  const species = facts.speciesName ?? tx("friendCard.unknownSpecies");
  return (
    <>
      {plantNameText(species, facts.speciesLatinName)}
      {` · ${facts.location ?? tx("sharing.locationUnknown")}`}
    </>
  );
}

/**
 * One plant (US-QS-32, SG-CTRL-02, SG-LIST-03, US-SOZ-14): the row with the thumbnail, the plant's own name as its title, its
 * species and place as the line under it and the switch at the trailing edge; the switch is named "<Name> mit Freunden teilen"
 * (the second half is read, not shown). Under it stands the row of the photo choice. The thumbnail is the keeper's own latest
 * photo of the plant (private plants too, it is the keeper's own account), asked once the row is near the viewport (NFR-12). A
 * plant without a photo, and a photo that is not there yet or failed, keep the drawn placeholder (SG-PHOTO-02). While "Alles
 * privat" is on (`paused`) the thumbnail is dimmed: the choices stay stored, and the switches still work (F-0373).
 *
 * The photo switch is there for every plant. On a plant that is not shared it is inactive (`aria-disabled`, so it keeps the
 * focus and the line is read with it) and one short line names why (SP-3, P-09). Its change is
 * `onSetPhotos`; the share stays as it is.
 */
export function PlantRows(props: {
  row: Specimen;
  /** The plant is shared with friends. */
  shared: boolean;
  /** `Share_Photos` of the plant; off for a plant that is not shared. */
  photoShared: boolean;
  busy: boolean;
  paused?: boolean;
  photos: Photos | undefined;
  onSet: (specimenId: string, share: boolean) => void;
  onSetPhotos: (specimenId: string, photos: boolean) => void;
}) {
  const { row, shared } = props;
  const path = props.photos?.byPlant[row.id];
  const [ref, src] = useObjectPhoto(path === undefined ? undefined : props.photos?.access, path);
  const meta = metaOf(props.photos?.facts?.[row.id]);
  return (
    <li className={HAIRLINE}>
      <div ref={ref}>
        <SwitchRow
          bare
          leading={
            <span className={cn("flex", props.paused && "opacity-50")}>
              <Thumbnail src={src} alt="" />
            </span>
          }
          label={
            <>
              {plantNameText(row.name, props.photos?.facts?.[row.id]?.speciesLatinName)}{" "}
              <span className="sr-only">{tx("sharing.rowSr")}</span>
            </>
          }
          {...(meta === undefined ? {} : { help: meta })}
          checked={shared}
          writing={props.busy}
          onCheckedChange={(share) => props.onSet(row.id, share)}
        />
        <SwitchRow
          bare
          leading={<Indent />}
          label={tx("sharing.photo", { name: row.name })}
          {...(shared ? {} : { help: tx("sharing.photoNeedsShare") })}
          checked={shared && props.photoShared}
          writing={props.busy}
          inactive={!shared}
          onCheckedChange={(photos) => props.onSetPhotos(row.id, photos)}
        />
      </div>
    </li>
  );
}
