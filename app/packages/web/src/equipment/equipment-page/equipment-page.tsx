import { useCallback, useRef } from "react";
import { useFeature, useInvalidate } from "../../shared/data";
import { LoadFrame } from "@/shared/patterns/states/request-state/load-frame/load-frame";
import { loadEquipment, type EquipmentData } from "../equipment-api";
import {
  EquipmentBody,
  type Host,
  type Opener,
} from "./equipment-screen/equipment-body/equipment-body";
import { DevicesHeader } from "./equipment-screen/devices-page/devices-page";
import { EquipmentPageSkeleton } from "./equipment-page.skeleton";
import { PageHeader, type PageActions } from "@/shared/patterns/navigation/page-header/page-header";
import { useCountedAdd } from "@/shared/patterns/navigation/page-header/add-action/add-action";
import {
  useDevicePageId,
  useDevicesPage,
} from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { texts } from "@/shared/lib/text-rules/texts";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import table from "../equipment.de.json";

const t = texts(table);
const KEY = ["equipment", "list"] as const;
type Token = () => Promise<string | undefined>;

/** What the address names: the equipment itself, the page of the list (`/collection/devices`) or the page of one device. */
function useShownPage() {
  const device = useDevicePageId();
  const list = useDevicesPage();
  if (device !== null) return { device, kind: "device" as const, loading: t("device.loading") };
  return { device, kind: list ? ("list" as const) : undefined, loading: t("page.loading") };
}

/**
 * The "+" of the bar, "Gerät erfassen" (SG-HEAD-05): the one add action of the screen and of the page of the list, inactive
 * until the list is there, none without a device (the empty state has its own) and none on the page of a device. The screen
 * gives it to its host; the page of the list has a bar of its own and takes it. It opens the form blank.
 */
function useNewDevice(host: Host | undefined, kind: "device" | "list" | undefined) {
  const opener = useRef<Opener>(null);
  const add = useCountedAdd({
    report: kind === "list" ? undefined : host?.onActions,
    label: t("items.none.action"),
    onAdd: kind === "device" ? undefined : (from) => opener.current?.open(from),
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

/**
 * Equipment (US-EQU-01): the list of what the keeper owns and the form to record more. It works without any
 * recommendation (FR-EQU-01) and is private to the account (P-05). The destination "Sammlung" shows it below its title; the page
 * of the list and the page of a device (`/collection/device/<id>`) replace it there, with a header of their own and the free
 * height of the destination. The header of the list page stands above its load state (SG-STATE-02).
 */
export function EquipmentPage(props: { api: string; token: Token; host?: Host }) {
  const { api, token, host } = props;
  const { device, kind, loading } = useShownPage();
  const reload = useInvalidate(KEY);
  const social = useFeature("social");
  const recommendations = useFeature("recommendations");
  const load = useCallback(
    (tok: string) => loadEquipment(api, tok, fetch, { sharing: social, recommendations }),
    [api, social, recommendations],
  );
  const page = kind !== undefined;
  const add = useNewDevice(host, kind);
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
          {kind === "list" ? (
            <DevicesHeader headingId="equipment-title" actions={add.actions} />
          ) : null}
          {page ? null : <Title hosted={host !== undefined} actions={add.actions} />}
          {page ? null : <p className="text-sm text-muted-foreground">{t("page.help")}</p>}
          <LoadFrame
            queryKey={KEY}
            token={token}
            load={load}
            loadingText={loading}
            loadingFallback={<EquipmentPageSkeleton label={loading} page={kind} />}
            {...(kind === "device" ? { heading: t("device.title") } : {})}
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
