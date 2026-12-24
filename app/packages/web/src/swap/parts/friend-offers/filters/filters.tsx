import type { OfferType } from "@pflanzendex/core";
import { Checkbox } from "@/shared/ui/checkbox";
import { Select } from "@/shared/ui/select";
import { texts } from "@/shared/lib/text-rules/texts";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import table from "../../../swap.de.json";
import { TYPE_TEXT } from "../../offer-form/health-text";
import type { ExchangeFilters } from "../../../api/exchange-api";

const t = texts(table);

export function Filters(props: { value: ExchangeFilters; onChange: (v: ExchangeFilters) => void }) {
  const { value } = props;
  return (
    // The bottoms level: the 44 px box stands on the line of the select, not between it and its label.
    <ControlRow align="bottom">
      <label className="text-sm font-semibold">
        <Stack dense as="span">
          {t("friends.typeLabel")}
          <Select
            value={value.type}
            onChange={(e) => props.onChange({ ...value, type: e.target.value as OfferType | "" })}
          >
            <option value="">{t("friends.allTypes")}</option>
            {(Object.keys(TYPE_TEXT) as OfferType[]).map((t) => (
              <option key={t} value={t}>
                {TYPE_TEXT[t]}
              </option>
            ))}
          </Select>
        </Stack>
      </label>
      <Checkbox
        checked={value.lack}
        onChange={(e) => props.onChange({ ...value, lack: e.target.checked })}
      >
        {t("friends.lackFilter")}
      </Checkbox>
    </ControlRow>
  );
}
