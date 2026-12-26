import { useCallback, type ReactElement } from "react";
import type { NavigateFunction } from "react-router";
import { EQUIPMENT_TYPE_LAMP, type SharedDevice } from "@pflanzendex/core";
import { ScrollEntries } from "@/shared/patterns/responsive/entry-list/paging/scroll-entries/scroll-entries";
import { withUnit } from "@/shared/lib/format";
import { Columns } from "@/shared/patterns/layout/columns/columns";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { TextPair } from "@/shared/patterns/layout/text-pair/text-pair";
import { LoadFrame } from "@/shared/patterns/states/request-state/load-frame/load-frame";
import { PATHS } from "@/shared/patterns/navigation/navigation/navigation";
import { BarTextAction } from "@/shared/patterns/navigation/page-header/page-header";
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

/**
 * "Geräte" in the bar of a friend's collection opens the page with the devices the friend shares (US-EQU-12). It is a link as
 * long as the bar has room; when it has none it moves into the menu "Mehr" of the bar, where `navigate` takes the keeper to the
 * page (US-QS-15, SG-HEAD-04).
 */
export function friendEquipmentAction(friendId: string, navigate: NavigateFunction): ReactElement {
  const to = friendDevicesAddress(friendId);
  return (
    <BarTextAction
      key="equipment"
      label={t("friendCollection.devices")}
      to={to}
      variant="plain"
      size="sm"
      onSelect={() => void navigate(to)}
    />
  );
}

function Device({ d }: { d: SharedDevice }) {
  return (
    <div className="min-w-0 rounded-lg border border-border p-3">
      <Stack dense>
        <TextPair>
          <h3 className="break-words font-semibold">{d.name}</h3>
          <p className="m-0 text-sm text-muted-foreground">{label(d.type)}</p>
        </TextPair>
        <div className="text-sm">
          <Columns kind="terms" as="dl">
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
          </Columns>
        </div>
        {d.note ? <p className="break-words text-sm">{d.note}</p> : null}
      </Stack>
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
    <section className="flex min-w-0 flex-col">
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
