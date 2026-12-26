import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/shared/ui/button";
import { Banner } from "@/shared/patterns/states/banner/banner";
import { LayerSheet, useLayer } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { plurals, texts } from "@/shared/lib/text-rules/texts";
import type {
  ApiError,
  LightLocation,
  LightZone,
  Response,
  ZoneUser,
} from "../../shared/light-api/light-api";
import { ErrorMessage } from "../../shared/ui/message/message";
import { useDeleteWithFocus } from "../../shared/ui/delete-with-focus/use-delete-with-focus";
import { LocationForm, type LocationInput } from "../locations-view/locations-view";
import { PageSections } from "@/shared/patterns/layout/page-sections/page-sections";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import table from "../../light.de.json";

const t = texts(table);
const plural = plurals(table);

/** How many plants stood at the location when the sheet opened; `null` while unknown (the read failed or still runs, P-08). */
export type PlantCount = number | null;

type Save = (e: LocationInput, plants: PlantCount) => Promise<ApiError | null>;

/** The id of the layer that changes one location (`?sheet=location-<id>`, US-QS-19). */
export const locationLayerId = (id: string) => `location-${id}`;

const plantsOf = (users: readonly ZoneUser[]) => users.filter((u) => u.kind === "specimen");

/**
 * The plants that stand at the location, read once when the sheet opens (Q-139). A failed read leaves the count unknown:
 * the sheet shows no line, and the delete decides on its own what stands there (P-10).
 */
function usePlantCount(load: () => Promise<Response<readonly ZoneUser[]>>): PlantCount {
  const [count, setCount] = useState<PlantCount>(null);
  const read = useRef(load);
  useEffect(() => {
    let current = true;
    void read.current().then((r) => {
      if (current && r.ok) setCount(plantsOf(r.value).length);
    });
    return () => {
      current = false;
    };
  }, []);
  return count;
}

/** The refusal of a delete that plants block: it says how many and what to do next, in place (SG-FEED-01, P-09, P-10). */
function Refusal({ error }: { error: ApiError }) {
  const plants = plantsOf(error.data ?? []).length;
  if (plants === 0) return <ErrorMessage error={error} />;
  return (
    <Banner variant="error" className="break-words">
      <p>{plural.counted("locationLayer.plants", plants)}</p>
    </Banner>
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
 * The content of the sheet of a location: the form with the line of its plants under the zone (Q-139), and the delete as a
 * red plain button after it (SG-BTN-03), apart from the bar of the form. Deleting asks nothing (SG-SHEET-06): an empty
 * location is gone at once and its row offers the undo; a location that anything uses is refused, the sheet stays open and
 * the refusal stands under the button.
 */
function LocationSheet(props: {
  location: LightLocation;
  zones: readonly LightZone[];
  onUpdate: Save;
  onDelete: () => Promise<ApiError | null>;
  loadUsers: () => Promise<Response<readonly ZoneUser[]>>;
  close: () => void;
}) {
  const { location, close } = props;
  const plants = usePlantCount(props.loadUsers);
  const [error, setError] = useState<ApiError | null>(null);
  return (
    <PageSections>
      <LocationForm
        zones={props.zones}
        start={location}
        onCancel={close}
        zoneNote={
          plants
            ? t(plants === 1 ? "location.appliesTo.one" : "location.appliesTo.other", {
                count: plants,
                name: location.name,
              })
            : undefined
        }
        onSave={async (e) => {
          const f = await props.onUpdate(e, plants);
          if (!f) close();
          return f;
        }}
      />
      {/* A delete writes at once: the offline reason stands right under the button (US-QS-30). */}
      <Stack dense>
        <Button
          type="button"
          variant="destructive-plain"
          needsNetwork
          onClick={() => {
            setError(null);
            void props.onDelete().then((f) => {
              setError(f);
              if (!f) close();
            });
          }}
        >
          {t("locationLayer.delete")}
        </Button>
      </Stack>
      {error && (
        <InView>
          <Refusal error={error} />
        </InView>
      )}
    </PageSections>
  );
}

/**
 * The layer that changes one location (US-QS-19, US-LIC-05): its form, its zone included, and deleting. A deleted location
 * leaves the focus on the heading of the list view (`useDeleteWithFocus`).
 */
export function LocationLayer(props: {
  location: LightLocation;
  zones: readonly LightZone[];
  onUpdate: Save;
  onDelete: () => Promise<ApiError | null>;
  loadUsers: () => Promise<Response<readonly ZoneUser[]>>;
}) {
  const { location } = props;
  const { closeLayer } = useLayer(locationLayerId(location.id));
  const remove = useDeleteWithFocus(props.onDelete);
  return (
    <LayerSheet id={locationLayerId(location.id)} title={t("locationLayer.title")}>
      <LocationSheet
        location={location}
        zones={props.zones}
        onUpdate={props.onUpdate}
        onDelete={remove}
        loadUsers={props.loadUsers}
        close={closeLayer}
      />
    </LayerSheet>
  );
}
