import { useCallback } from "react";
import { useFeature, useInvalidate } from "../../shared/data";
import { LoadFrame } from "@/shared/patterns/states/request-state/load-frame/load-frame";
import { loadEquipment, type EquipmentData } from "../equipment-api";
import { EquipmentBody, type Host } from "./equipment-screen/equipment-body/equipment-body";
import { EquipmentPageSkeleton } from "./equipment-page.skeleton";
import { PageHeader } from "@/shared/patterns/navigation/page-header/page-header";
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

/**
 * What the address names: the equipment itself, the page of the list (`/collection/devices`) or the page of one device. A
 * page has a heading of its own, and it says what loads and what failed.
 */
function useShownPage() {
  const device = useDevicePageId();
  const list = useDevicesPage();
  if (device !== null)
    return {
      device,
      kind: "device" as const,
      loading: t("device.loading"),
      heading: t("device.title"),
    };
  return list
    ? { device, kind: "list" as const, loading: t("page.loading"), heading: t("page.title") }
    : { device, kind: undefined, loading: t("page.loading"), heading: undefined };
}

/**
 * Equipment (US-EQU-01): the list of what the keeper owns and the form to record more. It works without any
 * recommendation (FR-EQU-01) and is private to the account (P-05). The destination "Sammlung" shows it below its title; the page
 * of the list and the page of a device (`/collection/device/<id>`) replace it there, with a heading of their own and the free
 * height of the destination.
 */
export function EquipmentPage(props: { api: string; token: Token; host?: Host }) {
  const { api, token, host } = props;
  const { device, kind, loading, heading } = useShownPage();
  const reload = useInvalidate(KEY);
  const social = useFeature("social");
  const recommendations = useFeature("recommendations");
  const load = useCallback(
    (tok: string) => loadEquipment(api, tok, fetch, { sharing: social, recommendations }),
    [api, social, recommendations],
  );
  const page = kind !== undefined;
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
        {...(page ? {} : { "aria-labelledby": "equipment-title" })}
        className={page ? "flex min-h-0 min-w-0 flex-1 flex-col" : "min-w-0"}
      >
        <Stack fill={page}>
          {page ? null : host ? (
            <h2 id="equipment-title" className="sr-only">
              {t("page.title")}
            </h2>
          ) : (
            <PageHeader headingId="equipment-title" title={t("page.title")} />
          )}
          {page ? null : <p className="text-sm text-muted-foreground">{t("page.help")}</p>}
          <LoadFrame
            queryKey={KEY}
            token={token}
            load={load}
            loadingText={loading}
            loadingFallback={<EquipmentPageSkeleton label={loading} page={kind} />}
            {...(heading ? { heading } : {})}
            {...(host?.onSettled ? { onSettled: host.onSettled } : {})}
          >
            {(data: EquipmentData) => (
              <EquipmentBody
                data={data}
                api={api}
                token={token}
                onWritten={reload}
                host={host}
                device={device}
              />
            )}
          </LoadFrame>
        </Stack>
      </section>
    </div>
  );
}
