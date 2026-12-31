// German texts of the care errors of the measurements (corrections and deletion of US-WAC-08, the photo of US-WAC-06) and
// of the variegation events (US-VAR-07), kept apart so `error.ts` stays under the file size limit.

const VARIEGATION_ERROR_TEXTS = {
  "variegation.not_variegated":
    "Diese Pflanze ist keine panaschierte Sorte. Ereignisse lassen sich nur bei einer solchen Sorte eintragen; es wurde nichts gesichert.",
  "variegation.date_in_future":
    "Das Datum des Ereignisses liegt in der Zukunft. Wähle heute oder ein früheres Datum.",
  "variegation.note_invalid":
    "Die Notiz darf höchstens 500 Zeichen lang sein und nicht leer sein. Es wurde nichts gesichert.",
  "variegation.not_found":
    "Dieses Ereignis gibt es nicht. Lade die Liste neu; es wurde nichts geändert.",
  "variegation.photo_exists":
    "Zu diesem Ereignis gibt es schon ein Foto. Bestätige, dass es ersetzt werden soll; bis dahin bleibt das alte Foto unverändert.",
  "variegation.photo_not_found": "Zu diesem Ereignis gibt es kein Foto.",
} as const;

export const CARE_ERROR_TEXTS = {
  ...VARIEGATION_ERROR_TEXTS,
  "measurement.exists": "Diese Messung steht schon wieder im Verlauf. Lade ihn neu.",
  "measurement.not_found": "Diese Messung gibt es nicht mehr. Lade die Seite neu.",
  "measurement.photo_not_found": "Zu dieser Messung gibt es kein Foto.",
  "measurement.photo_exists":
    "Zu dieser Messung gibt es schon ein Foto. Bestätige, dass es ersetzt werden soll; bis dahin bleibt das alte Foto unverändert.",
};
