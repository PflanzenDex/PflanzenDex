import { useState } from "react";
import { EQUIPMENT_SHARE_FRIENDS, SHARE_NOTE_LIMITS } from "@pflanzendex/core";
import { Button } from "@/shared/ui/button";
import { MoreHelp } from "@/shared/ui/more-help";
import { FormRoot } from "@/shared/ui/form";
import { Input } from "@/shared/ui/input";
import { Select } from "@/shared/ui/select";
import { texts } from "@/shared/lib/text-rules/texts";
import type { EquipmentRow } from "../../../equipment-api";
import table from "../../../equipment.de.json";
import { Stack } from "@/shared/patterns/layout/stack/stack";

const t = texts(table);

export interface SharingActions {
  busy: boolean;
  /** The note of each shared piece of equipment by id; equipment not in the map is private (P-05). */
  shared: ReadonlyMap<string, string | null>;
  onShare: (item: EquipmentRow, share: "private" | "friends", note: string | null) => void;
}

/**
 * Sharing a piece of equipment with friends (US-EQU-12): private by default. Friends see only type, name, model, the
 * light level of a lamp's zone and the note, never price, place of purchase, serial number, location or purchase date.
 * Sharing never recommends anything to a friend (FR-EQU-07).
 */
export function Sharing(props: { item: EquipmentRow; actions: SharingActions }) {
  const { item, actions } = props;
  const isShared = actions.shared.has(item.id);
  const saved = actions.shared.get(item.id) ?? "";
  const [share, setShare] = useState<"private" | "friends">(isShared ? "friends" : "private");
  const [note, setNote] = useState(saved);
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    actions.onShare(item, share, share === EQUIPMENT_SHARE_FRIENDS ? note.trim() || null : null);
  };
  return (
    <FormRoot
      onSubmit={submit}
      aria-label={t("share.form", { name: item.name })}
      className="text-sm"
    >
      <Stack>
        <label className="min-w-0">
          <Stack dense as="span">
            {t("share.audience")}
            <Select
              value={share}
              onChange={(e) => setShare(e.target.value as "private" | "friends")}
            >
              <option value="private">{t("share.private")}</option>
              <option value="friends">{t("share.friends")}</option>
            </Select>
          </Stack>
        </label>
        {share === EQUIPMENT_SHARE_FRIENDS ? (
          <label className="min-w-0">
            <Stack dense as="span">
              {t("share.note")}
              <Input
                value={note}
                maxLength={SHARE_NOTE_LIMITS.max}
                onChange={(e) => setNote(e.target.value)}
              />
            </Stack>
          </label>
        ) : null}
        {/* One line at 14 px (SG-COPY-05, SG-TYPE-03); the full list and the withdrawal sit behind Mehr erfahren. */}
        <MoreHelp more={t("share.more")}>{t("share.help")}</MoreHelp>
        <Button type="submit" size="touch" variant="secondary" disabled={actions.busy}>
          {t("share.save")}
        </Button>
      </Stack>
    </FormRoot>
  );
}
