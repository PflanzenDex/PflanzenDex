import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/shared/ui/button";
import { Banner } from "@/shared/patterns/states/banner/banner";
import { LayerSheet, useLayer } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { GroupedList, GroupedRow } from "@/shared/lists/grouped-list/grouped-list";
import { plantAddress } from "@/shared/patterns/navigation/navigation/navigation";
import { plurals, texts } from "@/shared/lib/text-rules/texts";
import type { ApiError, LightZone, ZoneUser } from "../../shared/light-api/light-api";
import { ErrorMessage } from "../../shared/ui/message/message";
import { userKind } from "../../shared/texts";
import { useDeleteWithFocus } from "../../shared/ui/delete-with-focus/use-delete-with-focus";
import { ZoneForm, type ZoneInput } from "../zones-view/zones-view";
import table from "../../light.de.json";

const t = texts(table);
const plural = plurals(table);

type Save = (e: ZoneInput) => Promise<ApiError | null>;

/** The id of the layer that changes one zone (`?sheet=zone-<id>`, US-QS-19). */
export const zoneLayerId = (id: string) => `zone-${id}`;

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
 * The refusal of a delete that something uses (Q-122, issue 2072, P-09, P-10): it says how many locations and plants use the
 * zone and what to do, and every user is a named row (a plant links to its page). A refusal without users keeps the text of its code.
 */
function Refusal({ error, zone }: { error: ApiError; zone: LightZone }) {
  const users = error.data ?? [];
  if (users.length === 0) return <ErrorMessage error={error} />;
  return (
    <div className="flex flex-col gap-4">
      <Banner variant="error" className="break-words">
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
    </div>
  );
}

/** The refusal comes into view: on a short phone the sheet ends at the button, so the text below it would stay unseen (P-10). */
function InView({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.scrollIntoView?.({ block: "nearest" });
  }, []);
  return <div ref={ref}>{children}</div>;
}

/**
 * The layer that changes one light zone (US-QS-19, US-LIC-05): the form, and the delete as a red plain button after it
 * (SG-BTN-03), apart from the bar of the form. Deleting asks nothing (Q-122, SG-SHEET-06): an unused zone is gone at once
 * and its row offers the undo; a zone that anything uses is refused, the sheet stays open and the refusal stands under the
 * button with a row for each user. A deleted zone leaves the focus on the heading of the list view (`useDeleteWithFocus`).
 */
export function ZoneLayer(props: {
  zone: LightZone;
  onUpdate: Save;
  onDelete: () => Promise<ApiError | null>;
}) {
  const { zone } = props;
  const { closeLayer } = useLayer(zoneLayerId(zone.id));
  const [error, setError] = useState<ApiError | null>(null);
  const remove = useDeleteWithFocus(props.onDelete);
  return (
    <LayerSheet id={zoneLayerId(zone.id)} title={t("zoneLayer.title")}>
      <div className="flex flex-col gap-6">
        <ZoneForm
          start={zone}
          onCancel={closeLayer}
          onSave={async (e) => {
            const f = await props.onUpdate(e);
            if (!f) closeLayer();
            return f;
          }}
        />
        <Button
          type="button"
          variant="destructive-plain"
          onClick={() => {
            setError(null);
            void remove().then((f) => {
              setError(f);
              if (!f) closeLayer();
            });
          }}
        >
          {t("zoneLayer.delete")}
        </Button>
        {error && (
          <InView>
            <Refusal error={error} zone={zone} />
          </InView>
        )}
      </div>
    </LayerSheet>
  );
}
