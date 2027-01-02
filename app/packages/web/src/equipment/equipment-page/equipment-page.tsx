import { useCallback, useRef } from "react";
import { useFeature, useInvalidate } from "../../shared/data";
import { LoadFrame } from "@/shared/patterns/states/request-state/load-frame/load-frame";
import { loadEquipment, type EquipmentData } from "../equipment-api";
import {
  EquipmentBody,
  type Host,
  type Opener,
} from "./equipment-screen/equipment-body/equipment-body";
import { PageTitleBar } from "./equipment-screen/devices-page/devices-page";
import {
  PART_TITLES,
  useEquipmentPart,
  type EquipmentPart,
} from "./equipment-screen/part-page/part-page";
import { EquipmentPageSkeleton } from "./equipment-page.skeleton";
import { DevicePageSkeleton } from "./equipment-screen/device-page/device-page.skeleton";
import { PageHeader, type PageActions } from "@/shared/patterns/navigation/page-header/page-header";
import { useCountedAdd } from "@/shared/patterns/navigation/page-header/add-action/add-action";
import {
  useDevicePageId,
  useDevicesPage,
  useParentBack,
} from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { texts } from "@/shared/lib/text-rules/texts";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import table from "../equipment.de.json";
import substrateTable from "../overviews/substrate-view/substrate-view.de.json";

const t = texts(table);
/** The pages of a topic that have an add action, with its words (SG-HEAD-05). */
const ADD_LABELS: Partial<Record<EquipmentPart, string>> = {
  equipmentWishes: t("wishes.create"),
  substrate: texts(substrateTable)("add.action"),
};
const KEY = ["equipment", "list"] as const;
type Token = () => Promise<string | undefined>;

/** What the address names: the equipment itself, a page of one of its topics, of its list or of one device. */
function useShownPage() {
  const device = useDevicePageId();
  const list = useDevicesPage();
  const part = useEquipmentPart();
  if (device !== null)
    return { device, part: null, kind: "device" as const, loading: t("device.loading") };
  if (part !== null) return { device, part, kind: "part" as const, loading: t("page.loading") };
  return { device, part, kind: list ? ("list" as const) : undefined, loading: t("page.loading") };
}

/**
 * The "+" of the bar (SG-HEAD-05): the one add action of a view. The screen and the page of the list add a device ("Gerät
 * erfassen"), the page of the wishes a wish and the page of the substrate a component; the other pages have none. It is
 * inactive until the list is there and none without an entry, whose empty state has its own action (SG-LIST-02). The screen
 * gives it to its host; a page has a bar of its own and takes it. It opens the form blank.
 */
function useBarAdd(
  host: Host | undefined,
  kind: "device" | "list" | "part" | undefined,
  part: EquipmentPart | null,
) {
  const opener = useRef<Opener>(null);
  const label = part === null ? undefined : ADD_LABELS[part];
  const without = kind === "device" || (kind === "part" && label === undefined);
  const add = useCountedAdd({
    report: kind === "list" || kind === "part" ? undefined : host?.onActions,
    label: label ?? t("items.none.action"),
    onAdd: without ? undefined : (from) => opener.current?.open(from),
    opensDialog: true,
  });
  return { ...add, opener };
}

/** Below the title of a destination the heading is a section name; on its own the screen has its header, with the "+". */
function Title(props: { hosted: boolean; actions: PageActions | undefined }) {
  return props.hosted ? (
    <h2 id="equipment-title" className="sr-only">
      {t("page.title")}
    </h2>
  ) : (
    <PageHeader
      headingId="equipment-title"
      title={t("page.title")}
      {...(props.actions ? { actions: props.actions } : {})}
    />
  );
}

/** What stands above the load state: the header of a page, or the title and the help of the screen (SG-STATE-02). */
function Head(props: {
  kind: "device" | "list" | "part" | undefined;
  part: EquipmentPart | null;
  hosted: boolean;
  actions: PageActions | undefined;
}) {
  const { kind, part, actions } = props;
  if (kind === "device") return null;
  if (kind !== undefined)
    return (
      <PageTitleBar
        headingId="equipment-title"
        title={t(part === null ? "page.title" : PART_TITLES[part])}
        actions={actions}
      />
    );
  return (
    <>
      <Title hosted={props.hosted} actions={actions} />
      <p className="text-sm text-muted-foreground">{t("page.help")}</p>
    </>
  );
}

/**
 * How the load of a view shows (US-QS-14, DS-52): a page the keeper opened shows its skeleton at once, and the page of a
 * device stands under its header with the way back to the list, which it keeps when the load fails.
 */
function useLoadShape(kind: "device" | "list" | "part" | undefined, loading: string) {
  const back = useParentBack("collection", "device");
  if (kind !== "device")
    return {
      loadingFallback: <EquipmentPageSkeleton label={loading} page={kind} />,
      ...(kind === undefined ? {} : { skeletonAtOnce: true }),
    };
  const title = t("device.title");
  return {
    loadingFallback: <DevicePageSkeleton title={title} label={loading} back={back} />,
    skeletonAtOnce: true,
    heading: title,
    back,
  };
}

/**
 * Equipment (US-EQU-01): the list of what the keeper owns and the form to record more. It works without any
 * recommendation (FR-EQU-01) and is private to the account (P-05). The destination "Sammlung" shows it below its title; the
 * page of the list, the page of a device (`/collection/device/<id>`) and the pages of its topics (`/collection/costs` and so
 * on) replace it there, with a header of their own and the free height of the destination. The header of the list page and of
 * a topic page stands above its load state (SG-STATE-02).
 */
export function EquipmentPage(props: { api: string; token: Token; host?: Host }) {
  const { api, token, host } = props;
  const { device, part, kind, loading } = useShownPage();
  const reload = useInvalidate(KEY);
  const social = useFeature("social");
  const recommendations = useFeature("recommendations");
  const load = useCallback(
    (tok: string) => loadEquipment(api, tok, fetch, { sharing: social, recommendations }),
    [api, social, recommendations],
  );
  const page = kind !== undefined;
  const add = useBarAdd(host, kind, part);
  const shape = useLoadShape(kind, loading);
  return (
    <div
      className={
        page
          ? "flex min-h-0 min-w-0 flex-1 flex-col"
          : host
            ? "min-w-0"
            : "rounded-2xl border border-border bg-card px-4 py-6 md:p-7"
      }
    >
      <section
        {...(kind === "device" ? {} : { "aria-labelledby": "equipment-title" })}
        className={page ? "flex min-h-0 min-w-0 flex-1 flex-col" : "min-w-0"}
      >
        <Stack fill={page}>
          <Head kind={kind} part={part} hosted={host !== undefined} actions={add.actions} />
          <LoadFrame
            queryKey={KEY}
            token={token}
            load={load}
            loadingText={loading}
            {...shape}
            onFailed={add.setFailed}
          >
            {(data: EquipmentData) => (
              <EquipmentBody
                data={data}
                api={api}
                token={token}
                onWritten={reload}
                host={host}
                device={device}
                part={part}
                opener={add.opener}
                onCount={add.setCount}
              />
            )}
          </LoadFrame>
        </Stack>
      </section>
    </div>
  );
}
