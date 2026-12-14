import { useCallback } from "react";
import { useFeature, useInvalidate } from "../../shared/data";
import { LoadFrame } from "@/shared/patterns/states/request-state/load-frame/load-frame";
import { loadEquipment, type EquipmentData } from "../equipment-api";
import { EquipmentBody, type Host } from "./equipment-screen/equipment-body/equipment-body";
import { EquipmentPageSkeleton } from "./equipment-page.skeleton";
import { PageHeader } from "@/shared/patterns/navigation/page-header/page-header";

const KEY = ["equipment", "list"] as const;
type Token = () => Promise<string | undefined>;

/**
 * Equipment (US-EQU-01): the list of what the keeper owns and the form to record more. It works without any
 * recommendation (FR-EQU-01) and is private to the account (P-05). The destination "Sammlung" shows it below its title.
 */
export function EquipmentPage(props: { api: string; token: Token; host?: Host }) {
  const { api, token, host } = props;
  const reload = useInvalidate(KEY);
  const social = useFeature("social");
  const recommendations = useFeature("recommendations");
  const load = useCallback(
    (t: string) => loadEquipment(api, t, fetch, { sharing: social, recommendations }),
    [api, social, recommendations],
  );
  return (
    <div className={host ? "min-w-0" : "rounded-2xl border border-border bg-card px-4 py-6 md:p-7"}>
      <section aria-labelledby="equipment-title" className="flex min-w-0 flex-col gap-3">
        {host ? (
          <h2 id="equipment-title" className="sr-only">
            Geräte
          </h2>
        ) : (
          <PageHeader headingId="equipment-title" title="Geräte" />
        )}
        <p className="text-sm text-muted-foreground">
          Alles für die Pflege außer den Pflanzen; Fehlendes bleibt „unbekannt“.
        </p>
        <LoadFrame
          queryKey={KEY}
          token={token}
          load={load}
          loadingText="Geräte werden geladen …"
          loadingFallback={<EquipmentPageSkeleton label="Geräte werden geladen …" />}
        >
          {(data: EquipmentData) => (
            <EquipmentBody data={data} api={api} token={token} onWritten={reload} host={host} />
          )}
        </LoadFrame>
      </section>
    </div>
  );
}
