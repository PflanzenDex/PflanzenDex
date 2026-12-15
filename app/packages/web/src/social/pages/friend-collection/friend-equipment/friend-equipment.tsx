import { useCallback } from "react";
import { Link } from "react-router";
import { EQUIPMENT_TYPE_LAMP, type SharedDevice } from "@pflanzendex/core";
import { ScrollEntries } from "@/shared/patterns/responsive/entry-list/paging/scroll-entries/scroll-entries";
import { withUnit } from "@/shared/lib/format";
import { LoadFrame } from "@/shared/patterns/states/request-state/load-frame/load-frame";
import { PATHS } from "@/shared/patterns/navigation/navigation/navigation";
import { Button } from "@/shared/ui/button";
import { EmptySection } from "@/shared/patterns/elements/empty-state/empty-section/empty-section";
import { loadFriendEquipment } from "../../../api/friends-api";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../../../social.de.json";
import { FriendEquipmentSkeleton } from "./friend-equipment.skeleton";

const t = texts(table);

/** The German names of the equipment types (the codes stay English; the same names as under "Equipment"). */
const TYPE_KEYS = {
  Lamp: "friendEquipment.type.lamp",
  Timer: "friendEquipment.type.timer",
  Sensor: "friendEquipment.type.sensor",
  Ventilation: "friendEquipment.type.ventilation",
  Pump: "friendEquipment.type.pump",
  Pot: "friendEquipment.type.pot",
  Substrate: "friendEquipment.type.substrate",
  Fertilizer: "friendEquipment.type.fertilizer",
  "Plant agent": "friendEquipment.type.plantAgent",
  Other: "friendEquipment.type.other",
} as const;
/** Devices per page on the page (starting value, assumption; #1029). */
const DEVICES_PER_PAGE = 2;

const label = (type: string) =>
  type in TYPE_KEYS ? t(TYPE_KEYS[type as keyof typeof TYPE_KEYS]) : type;

/** The address of the page with the devices of one friend: `/friends/<friendId>/devices` (HIG: a list is a pushed page, US-QS-32). */
export const friendDevicesAddress = (friendId: string) =>
  `${PATHS.friends}/${encodeURIComponent(friendId)}/devices`;

/** "Geräte" in the bar of a friend's collection opens the page with the devices the friend shares (US-EQU-12). */
export function FriendEquipmentOpener(props: { friendId: string }) {
  return (
    <Button asChild variant="plain" size="sm">
      <Link to={friendDevicesAddress(props.friendId)}>{t("friendCollection.devices")}</Link>
    </Button>
  );
}

function Device({ d }: { d: SharedDevice }) {
  return (
    <div className="@container min-w-0 rounded-lg border border-border p-3">
      <h3 className="break-words font-semibold">{d.name}</h3>
      <p className="m-0 text-sm text-muted-foreground">{label(d.type)}</p>
      <dl className="m-0 mt-2 grid grid-cols-1 gap-x-3 gap-y-1 text-sm @min-[12rem]:grid-cols-[auto_minmax(0,1fr)]">
        <dt>{t("friendEquipment.model")}</dt>
        <dd className="m-0">{d.model ?? t("friendEquipment.unknown")}</dd>
        {d.type === EQUIPMENT_TYPE_LAMP ? (
          <>
            <dt>{t("friendEquipment.lightLevel")}</dt>
            <dd className="m-0">
              {d.luxCeiling === null
                ? t("friendEquipment.unknown")
                : t("friendEquipment.upTo", { value: withUnit(d.luxCeiling, "lx") })}
            </dd>
          </>
        ) : null}
      </dl>
      {d.note ? <p className="mt-2 break-words text-sm">{d.note}</p> : null}
    </div>
  );
}

/**
 * The devices a friend shares (US-EQU-12): type, name, model, the light level of a lamp's zone and the friend's own note;
 * never price, place of purchase, serial number, location or purchase date. They appear only here, not in the feed, and
 * never come with a recommendation (FR-EQU-07). Only what the friend shares (P-05).
 */
export function FriendEquipment(props: {
  api: string;
  token: () => Promise<string | undefined>;
  friendId: string;
  name: string;
}) {
  const { api, friendId, name } = props;
  const load = useCallback((tk: string) => loadFriendEquipment(api, tk, friendId), [api, friendId]);
  // No heading of its own: the page's title is the one heading (US-QS-32, issue 2002, F-0267); the list is named below.
  return (
    <section className="flex min-w-0 flex-col gap-3">
      <LoadFrame
        queryKey={["social", "friend-equipment", friendId]}
        token={props.token}
        load={load}
        loadingText={t("equipment.loading")}
        loadingFallback={<FriendEquipmentSkeleton label={t("equipment.loading")} />}
      >
        {(data) =>
          data.devices.length === 0 ? (
            <EmptySection text={t("friendEquipment.none", { name })} />
          ) : (
            <ScrollEntries
              items={data.devices}
              pageSize={DEVICES_PER_PAGE}
              label={t("friendCollection.devicesOf", { name })}
              getKey={(d) => d.id}
              renderItem={(d) => <Device d={d} />}
            />
          )
        }
      </LoadFrame>
    </section>
  );
}
