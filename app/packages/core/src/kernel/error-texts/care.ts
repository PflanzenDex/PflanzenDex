// German texts of the care errors of the measurements (corrections and deletion of US-WAC-08, the photo of US-WAC-06), kept apart so `error.ts` stays under the file size limit.

export const CARE_ERROR_TEXTS = {
  "measurement.exists":
    "Diese Messung gibt es schon. Lade die Ansicht neu; es wurde nichts doppelt gespeichert.",
  "measurement.not_found":
    "Diese Messung gibt es nicht. Erfasse die Messung zuerst, dann geht es weiter; es wurde nichts gespeichert.",
  "measurement.photo_not_found": "Zu dieser Messung gibt es kein Foto.",
  "measurement.photo_exists":
    "Zu dieser Messung gibt es schon ein Foto. Bestätige, dass es ersetzt werden soll; bis dahin bleibt das alte Foto unverändert.",
};
