import { SPECIMEN_STATUS_ARCHIVED, type OfferMode, type OfferType } from "@pflanzendex/core";
import { Label } from "@/shared/ui/label";
import { Select } from "@/shared/ui/select";
import { MoreFields } from "@/shared/ui/form.more-fields";
import { texts } from "@/shared/lib/text-rules/texts";
import { Columns } from "@/shared/patterns/layout/columns/columns";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { Textarea } from "@/shared/ui/textarea";
import type { OwnSpecimenRow } from "../../../api/offers-api";
import { MODE_TEXT, TYPE_TEXT } from "../health-text";
import table from "../../../swap.de.json";

const t = texts(table);

export interface OfferFieldValues {
  specimenId: string;
  type: OfferType;
  mode: OfferMode;
  wish: string;
  note: string;
}

type FieldProps = { value: OfferFieldValues; onChange: (v: OfferFieldValues) => void };

/** The one line under a free text that tells who reads it (US-QS-32, F-0268): the friends read wish and note as typed. */
function Hint({ id }: { id: string }) {
  return (
    <p id={id} className="text-sm text-muted-foreground">
      {t("offerForm.readByFriends")}
    </p>
  );
}

/** The type of the offer (cutting, plant, offshoot) and the mode (swap or give away). */
function TypeModeFields({ value, onChange }: FieldProps) {
  return (
    <Columns kind="fields">
      <Stack dense>
        <Label htmlFor="offer-type">{t("offerFields.type")}</Label>
        <Select
          id="offer-type"
          value={value.type}
          onChange={(e) => onChange({ ...value, type: e.target.value as OfferType })}
        >
          {(Object.keys(TYPE_TEXT) as OfferType[]).map((k) => (
            <option key={k} value={k}>
              {TYPE_TEXT[k]}
            </option>
          ))}
        </Select>
      </Stack>
      <Stack dense>
        <Label htmlFor="offer-mode">{t("offerFields.mode")}</Label>
        <Select
          id="offer-mode"
          value={value.mode}
          onChange={(e) => onChange({ ...value, mode: e.target.value as OfferMode })}
        >
          {(Object.keys(MODE_TEXT) as OfferMode[]).map((k) => (
            <option key={k} value={k}>
              {MODE_TEXT[k]}
            </option>
          ))}
        </Select>
      </Stack>
    </Columns>
  );
}

/** The fields of the offer dialog (US-SOZ-08): specimen, type, mode, wish and note; the limits match the server. */
export function OfferFields(props: {
  specimens: readonly OwnSpecimenRow[];
  value: OfferFieldValues;
  onChange: (v: OfferFieldValues) => void;
}) {
  const { value, onChange } = props;
  return (
    <>
      <Stack dense>
        <Label htmlFor="offer-specimen">{t("offerFields.plant")}</Label>
        <Select
          id="offer-specimen"
          value={value.specimenId}
          onChange={(e) => onChange({ ...value, specimenId: e.target.value })}
        >
          <option value="">{t("offerFields.pickPlant")}</option>
          {props.specimens
            .filter((s) => s.status !== SPECIMEN_STATUS_ARCHIVED)
            .map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
        </Select>
      </Stack>
      <TypeModeFields value={value} onChange={onChange} />
      <MoreFields forced={value.wish.trim() !== "" || value.note.trim() !== ""}>
        <Stack dense>
          <Label htmlFor="offer-wish">{t("offerFields.wish")}</Label>
          <Hint id="offer-wish-hint" />
          <Textarea
            id="offer-wish"
            aria-describedby="offer-wish-hint"
            rows={2}
            maxLength={200}
            value={value.wish}
            onChange={(e) => onChange({ ...value, wish: e.target.value })}
          />
        </Stack>
        <Stack dense>
          <Label htmlFor="offer-note">{t("offerFields.note")}</Label>
          <Hint id="offer-note-hint" />
          <Textarea
            id="offer-note"
            aria-describedby="offer-note-hint"
            rows={2}
            maxLength={500}
            value={value.note}
            onChange={(e) => onChange({ ...value, note: e.target.value })}
          />
        </Stack>
      </MoreFields>
    </>
  );
}
