import { useEffect, useRef, useState } from "react";
import { Banner } from "@/shared/patterns/states/banner/banner";
import { GroupedList, GroupedRow } from "@/shared/lists/grouped-list/grouped-list";
import { plantAddress } from "@/shared/patterns/navigation/navigation/navigation";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { plurals, texts } from "@/shared/lib/text-rules/texts";
import type { ApiError, LightZone, Response, ZoneUser } from "../../../shared/light-api/light-api";
import { ErrorMessage } from "../../../shared/ui/message/message";
import { userKind } from "../../../shared/texts";
import table from "../../../light.de.json";

const t = texts(table);
const plural = plurals(table);

/** "a", "a und b", "a, b und c". */
function listed(parts: readonly string[]): string {
  const last = parts[parts.length - 1] ?? "";
  return parts.length < 2
    ? last
    : t("zoneLayer.join", { rest: parts.slice(0, -1).join(", "), last });
}

/** The count of the users of a zone in a phrase: "1 Standort und 2 Pflanzen"; what is neither is "weitere Einträge". */
function usersPhrase(users: readonly ZoneUser[]): string {
  const of = (kind: ZoneUser["kind"]) => users.filter((u) => u.kind === kind).length;
  const locations = of("location");
  const plants = of("specimen");
  const others = users.length - locations - plants;
  return listed(
    [
      locations > 0 ? plural.counted("zoneLayer.locations", locations) : "",
      plants > 0 ? plural.counted("zoneLayer.plants", plants) : "",
      others > 0 ? plural.counted("zoneLayer.others", others) : "",
    ].filter(Boolean),
  );
}

/**
 * One user of the zone: a plant opens its page, anything else is named (P-10). A location is a named row without a link: a
 * task sheet opens no other sheet (SG-SHEET-03, check SR-3), and the list of locations stands behind this sheet.
 */
function UserRow({ user }: { user: ZoneUser }) {
  if (user.kind === "specimen") {
    return <GroupedRow to={plantAddress(user.id)} title={user.name} meta={userKind(user)} />;
  }
  return <GroupedRow title={user.name} meta={userKind(user)} />;
}

/**
 * What uses the zone, as a banner and a named row for each user (Q-122, issue 2072, P-09, P-10): how many locations and
 * plants use it and what to do, and a plant links to its page. The same text stands before the tap (`info`, the delete is
 * off, SG-BTN-05) and after a refused tap (`error`).
 */
export function UsedBy(props: {
  users: readonly ZoneUser[];
  zone: LightZone;
  variant: "info" | "error";
  id?: string;
}) {
  const { users, zone } = props;
  return (
    <div id={props.id}>
      <Stack>
        <Banner variant={props.variant} className="break-words">
          <p>
            {t(users.length === 1 ? "zoneLayer.inUse.one" : "zoneLayer.inUse.other", {
              what: usersPhrase(users),
              name: zone.name,
            })}
          </p>
        </Banner>
        <GroupedList label={t("zoneLayer.users")} level={3}>
          {users.map((u) => (
            <UserRow key={`${u.kind}-${u.id}`} user={u} />
          ))}
        </GroupedList>
      </Stack>
    </div>
  );
}

/** The refusal of a delete that something uses; a refusal without users keeps the text of its code. */
export function Refusal({ error, zone }: { error: ApiError; zone: LightZone }) {
  const users = error.data ?? [];
  if (users.length === 0) return <ErrorMessage error={error} />;
  return <UsedBy users={users} zone={zone} variant="error" />;
}

/**
 * What uses the zone, read once when its sheet opens. Until the answer is there, and when the read fails, the users stay
 * unknown (`null`): the delete then decides on its own and a refusal names them (P-10).
 */
export function useZoneUsers(
  load: () => Promise<Response<readonly ZoneUser[]>>,
): readonly ZoneUser[] | null {
  const [users, setUsers] = useState<readonly ZoneUser[] | null>(null);
  const read = useRef(load);
  useEffect(() => {
    let current = true;
    void read.current().then((r) => {
      if (current && r.ok) setUsers(r.value);
    });
    return () => {
      current = false;
    };
  }, []);
  return users;
}
