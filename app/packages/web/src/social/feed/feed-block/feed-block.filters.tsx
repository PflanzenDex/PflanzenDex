import { useState } from "react";
import { Button } from "@/shared/ui/button";
import { Checkbox } from "@/shared/ui/checkbox";
import { Label } from "@/shared/ui/label";
import { Select } from "@/shared/ui/select";
import { keepTogether } from "@/shared/lib/format";
import { texts } from "@/shared/lib/text-rules/texts";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import type { FeedFilter } from "../../api/feed-api";
import { nameOf } from "../../parts/request-list/request-list";
import table from "../../social.de.json";

const t = texts(table);

const PERIODS = [7, 14, 30, 90] as const;
/** The days the list shows without a filter: news stay listed for 14 days (US-QS-32, Q-59; a starting value). */
export const DEFAULT_DAYS = 14;

type Friends = readonly { id: string; name: string | null }[];
type Props = { friends: Friends; value: FeedFilter; onChange: (f: FeedFilter) => void };

function Filters({ friends, value, onChange }: Props) {
  return (
    <ControlRow align="bottom">
      <Stack dense>
        <Label htmlFor="feed-friend">{t("feed.friend")}</Label>
        <Select
          id="feed-friend"
          value={value.friendId ?? ""}
          onChange={(e) => onChange({ ...value, friendId: e.target.value || null })}
        >
          <option value="">{t("feed.allFriends")}</option>
          {friends.map((f) => (
            <option key={f.id} value={f.id}>
              {nameOf(f.name)}
            </option>
          ))}
        </Select>
      </Stack>
      <Stack dense>
        <Label htmlFor="feed-days">{t("feed.period")}</Label>
        <Select
          id="feed-days"
          value={String(value.days)}
          onChange={(e) => onChange({ ...value, days: Number(e.target.value) })}
        >
          {PERIODS.map((d) => (
            <option key={d} value={d}>
              {keepTogether(t("feed.lastDays", { days: d }))}
            </option>
          ))}
        </Select>
      </Stack>
      <Checkbox
        checked={value.onlyNewSpecies}
        onChange={(e) => onChange({ ...value, onlyNewSpecies: e.target.checked })}
      >
        {t("feed.onlyNew")}
      </Checkbox>
    </ControlRow>
  );
}

/** How many filters differ from the default (all friends, 14 days, every kind). */
export const activeFilters = (f: FeedFilter) =>
  (f.friendId === null ? 0 : 1) + (f.days === DEFAULT_DAYS ? 0 : 1) + (f.onlyNewSpecies ? 1 : 0);

/** "Filter (n)" opens the filters in place; n counts the ones that differ from the default (issue 1157). */
export function FilterToggle(props: Props) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        type="button"
        variant="tinted"
        className="self-start"
        aria-expanded={open}
        aria-controls="feed-filters"
        onClick={() => setOpen((v) => !v)}
      >
        {t("feed.filter", { count: activeFilters(props.value) })}
      </Button>
      {open ? (
        <div id="feed-filters">
          <Filters friends={props.friends} value={props.value} onChange={props.onChange} />
        </div>
      ) : null}
    </>
  );
}
