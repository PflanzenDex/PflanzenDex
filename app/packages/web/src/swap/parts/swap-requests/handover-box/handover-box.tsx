import { useId, useState } from "react";
import type { SwapSide } from "@pflanzendex/core";
import { Button } from "@/shared/ui/button.with-write";
import { Input } from "@/shared/ui/input";
import { useUnsavedInput } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { texts } from "@/shared/lib/text-rules/texts";
import { GroupedList, GroupedRow } from "@/shared/lists/grouped-list/grouped-list";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { ARCHIVE_PATH } from "@/shared/patterns/navigation/navigation/navigation";
import { namedSpecies, nameInText } from "@/shared/species-name/species-name";
import { useBufferedInput, type OnBuffered } from "../../../../shared/data";
import table from "../../../swap.de.json";
import { PLANT_TYPE, swapTitle } from "../swap-text";

const t = texts(table);

/** A sentence with the plant's name: the scientific name in it is italic where the plant is named by it (SG-TYPE-06). */
const named = (s: SwapSide, sentence: string) =>
  nameInText(sentence, namedSpecies(s.speciesLatin, s.speciesGerman));

/**
 * Before the giver confirms a plant: it goes into the archive once the friend confirmed, or with this confirmation when the
 * friend confirmed already (US-SOZ-11, Q-149).
 */
function archiveSentence(s: SwapSide): string {
  const who = s.otherName ?? t("swap.friendFallbackNom");
  if (s.confirmedRecipient)
    return s.specimenName
      ? t("handover.archiveWithYou", { name: s.specimenName })
      : t("handover.archiveWithYouUnnamed");
  return s.specimenName
    ? t("handover.archiveBefore", { name: s.specimenName, who })
    : t("handover.archiveBeforeUnnamed", { who });
}

/** After the handover the giver's plant is in the archive, with a row to it, while it is still archived (US-SOZ-11, US-BES-07). */
function ArchiveNote({ s }: { s: SwapSide }) {
  return (
    <Stack dense>
      <p className="text-sm">
        {named(
          s,
          s.specimenName
            ? t("handover.archived", { name: s.specimenName })
            : t("handover.archivedUnnamed"),
        )}
      </p>
      <GroupedList>
        <GroupedRow to={ARCHIVE_PATH} title={t("handover.archiveLink")} />
      </GroupedList>
    </Stack>
  );
}

/**
 * The marker of the new plant. Typed, it asks before a way off the page drops it (SG-FORM-06, issue 3511). The field
 * reports itself, so a card that shows none never clears what another form of the page reported.
 */
function MarkerField(props: {
  value: string;
  /** A receipt that waits for the network holds the marker: nothing asks for it then (US-QS-10). */
  waits: boolean;
  onChange: (value: string) => void;
}) {
  const id = useId();
  useUnsavedInput(!props.waits && props.value.trim() !== "");
  return (
    <Stack dense>
      <label htmlFor={`${id}-marker`} className="text-sm font-semibold">
        {t("handover.markerLabel")}
      </label>
      <Input
        id={`${id}-marker`}
        value={props.value}
        maxLength={40}
        placeholder={t("handover.markerPlaceholder")}
        aria-describedby={`${id}-marker-hint`}
        onChange={(e) => props.onChange(e.target.value)}
      />
      <span id={`${id}-marker-hint`} className="text-sm text-muted-foreground">
        {t("handover.markerHint")}
      </span>
    </Stack>
  );
}

/**
 * The handover of an accepted swap (US-SOZ-11): each side confirms once, it counts only when both did. The recipient names
 * a marker for the new specimen only when the species is in the collection already (DM-BES-03): the field shows once the
 * server asks for it (`markerNeeded`, issue 2005); a refusal is
 * shown by the parent by its error code and the form stays. After my confirmation the card says who is awaited (P-09).
 * The giver of a plant is told before the confirmation that the plant goes into the archive, and after the handover where
 * it is, as long as it is archived (US-SOZ-11, Q-149).
 */
export function HandoverBox(props: {
  s: SwapSide;
  busy: boolean;
  /** The server refused the handover for a missing marker: the recipient already holds the species (DM-BES-03, issue 2005). */
  markerNeeded: boolean;
  onConfirm: (marker: string | null, onBuffered: OnBuffered) => void;
}) {
  const { s } = props;
  const [marker, setMarker] = useState("");
  const sent = useBufferedInput(marker);
  if (s.status === "handed_over")
    return s.role === "giver" && s.type === PLANT_TYPE && s.specimenArchived ? (
      <ArchiveNote s={s} />
    ) : null;
  if (s.status !== "accepted") return null;
  const recipient = s.role === "recipient";
  const mine = recipient ? s.confirmedRecipient : s.confirmedGiver;
  const title = swapTitle(s);
  if (mine)
    return (
      <p className="text-sm text-muted-foreground">
        {t("handover.waiting", { who: s.otherName ?? t("swap.friendFallbackNom") })}
      </p>
    );
  return (
    <Stack dense>
      {!recipient && s.type === PLANT_TYPE && (
        <p className="text-sm">{named(s, archiveSentence(s))}</p>
      )}
      {recipient && props.markerNeeded && (
        // The field shows only for a recipient who holds the species already: the server says so by its refusal (P-03, issue 2005).
        <MarkerField value={marker} waits={sent.buffered} onChange={setMarker} />
      )}
      <div>
        <Button
          type="button"
          size="touch"
          writing={props.busy}
          aria-label={t(recipient ? "handover.aria.receipt" : "handover.aria.handover", { title })}
          onClick={() =>
            props.onConfirm(recipient && marker.trim() ? marker.trim() : null, sent.onBuffered)
          }
        >
          {t(recipient ? "handover.button.receipt" : "handover.button.handover")}
        </Button>
      </div>
    </Stack>
  );
}
