// What the actions of a pot label know about the plant (US-BES-17, owner answer Q-136, SG-BTN-02): the last measurement and
// the one action that is due today. Watering is due when the server's due list holds the plant; measuring is due by the core
// rule `measurementOverdue` that "Heute" uses; fertilizing has no due rule, so it is never due (P-08). A read that fails
// leaves the action not due: the state lines say what is known and why something could not be read.
import {
  localToday,
  measurementOverdue,
  type MeasurementView,
  type Specimen,
} from "@pflanzendex/core";
import { loadMeasurementView } from "@/care";
import { loadReminderSettings, useWateringDue } from "@/monitoring";
import { currentTimeZone, useRequest } from "@/shared/data";

type Token = () => Promise<string | undefined>;

export function useLabelState(api: string, token: Token, specimen: Specimen) {
  const { id, name, caughtAt } = specimen;
  const measured = useRequest<MeasurementView>({
    // The key of the measure sheet: a saved measurement reads it again.
    queryKey: ["care", "measurements", id],
    token,
    load: (t) => loadMeasurementView(api, t, id),
  });
  const settings = useRequest({
    queryKey: ["monitoring", "reminder-settings"],
    token,
    load: (t) => loadReminderSettings(api, t),
  });
  const watering = useWateringDue(api, token, id);
  const view = measured.value;
  const measuring =
    view !== undefined &&
    settings.value !== undefined &&
    measurementOverdue(
      [{ id, name, lastMeasuredOn: view.last?.date ?? null, since: caughtAt }],
      localToday(new Date(), currentTimeZone()),
      settings.value.measurementDays,
    ).length > 0;
  const due: "water" | "measure" | null = watering ? "water" : measuring ? "measure" : null;
  return { due, measured };
}
