// German texts of the catalog errors: review (US-BES-10) and corrections (US-BES-16), and the CSV import of plants
// (US-BES-18, same epic), kept apart so `error.ts` stays under the file size limit.
export const REVIEW_ERROR_TEXTS = {
  "review.already_exists": "Für dieses Objekt läuft schon eine Prüfung.",
  "review.not_found": "Diesen Prüfvorgang gibt es nicht.",
  "review.not_rejected":
    "Diese Art ist nicht zurückgewiesen. Nur eine zurückgewiesene Art lässt sich erneut einreichen; es wurde nichts geändert.",
  "review.not_yours": "Diese Art gehört nicht zu deinem Konto. Es wurde nichts geändert.",
  "review.status_invalid": "Dieser Vorgang ist schon entschieden.",
  "review.reason_missing": "Zum Zurückweisen gehört ein Grund, den der Ersteller sehen kann.",
  "review.approval_in_use":
    "Andere Halter nutzen diese Art. Die Freigabe bleibt bestehen; nichts wurde geändert.",
  "review.take_back_unavailable":
    "Diese Freigabe lässt sich auf diesem Server gerade nicht zurücknehmen. Nichts wurde geändert.",
  "review.creator_missing":
    "Der Ersteller dieser Art ist nicht mehr vorhanden, daher lässt sich die Freigabe nicht zurücknehmen. Nichts wurde geändert.",
  "review.approval_incomplete":
    "Die Art ist nicht vollständig genug zur Freigabe. Prüfe die fehlenden Angaben und Quellen.",
  "review.merge_target_invalid":
    "Mit dieser Art lässt sich der Vorschlag nicht zusammenführen. Wähle eine bereits freigegebene Art, die nicht der Vorschlag selbst ist.",
  "review.merge_conflict":
    "Das Zusammenführen ist nicht möglich, weil der Ersteller bei der Zielart schon eine Pflanze mit demselben Kennzeichen hat. Es wurde nichts geändert; lass ihn das Kennzeichen ändern oder gib den Vorschlag frei.",
  "review.merge_lock_failed":
    "Der Vorschlag konnte für das Zusammenführen gerade nicht gesperrt werden. Es wurde nichts geändert; versuche es gleich noch einmal.",
  "review.name_approved":
    "Diesen lateinischen Namen gibt es schon freigegeben. Führe den Vorschlag mit der vorhandenen Art zusammen.",
  "review.species_missing":
    "Die Art zu dieser Sorte ist noch nicht freigegeben. Gib zuerst die Art frei, dann die Sorte. Es wurde nichts geändert.",
  "review.approval_linked":
    "Auf diese Art verweisen freigegebene Sorteneinträge. Die Freigabe bleibt bestehen; nichts wurde geändert.",
  "review.merge_same_entry":
    "Das ist zweimal derselbe Eintrag. Wähle zwei verschiedene Sorten; es wurde nichts geändert.",
  "review.entry_not_mergeable":
    "Zusammenführen lassen sich nur zwei freigegebene Sorteneinträge. Wähle beide neu aus; es wurde nichts geändert.",
  "review.merge_species_differ":
    "Die beiden Einträge gehören zu verschiedenen Arten und lassen sich nicht zusammenführen. Es wurde nichts geändert.",
  "review.merge_other_direction":
    "Nur der Eintrag, der aufgeht, hat eine Art. Führe die beiden andersherum zusammen, damit die Art erhalten bleibt. Es wurde nichts geändert.",
  "review.entry_merge_conflict":
    "Die Einträge ließen sich gerade nicht zusammenführen, weil sich gleichzeitig Daten geändert haben. Es wurde nichts geändert; versuche es gleich noch einmal.",
} as const;

export const CORRECTION_ERROR_TEXTS = {
  "correction.not_found": "Diese Korrektur gibt es nicht. Lade die Prüfliste neu.",
  "correction.decided":
    "Diese Korrektur ist schon entschieden. Lade die Prüfliste neu; es wurde nichts geändert.",
  "correction.no_change":
    "Der Katalog hat diesen Wert schon. Schlage einen anderen Wert vor oder lass es, wie es ist.",
  "correction.duplicate_open":
    "Diesen Wert hat schon jemand vorgeschlagen und er ist noch in Prüfung. Es wurde nichts doppelt angelegt.",
  "correction.name_taken":
    "Diesen Namen führt schon ein anderer Eintrag im Katalog. Der Vorschlag bleibt offen und es wurde nichts geändert. Lehne ihn mit einer Begründung ab.",
  "correction.version_not_found":
    "Diese Version des Feldes gibt es nicht. Öffne den Verlauf und wähle eine vorhandene Version.",
  "correction.unchanged":
    "Das Feld hat diesen Wert schon. Wähle eine frühere Version mit einem anderen Wert; es wurde nichts geändert.",
  "correction.own_vote":
    "Das ist dein eigener Vorschlag. Darüber stimmen andere ab; es wurde nichts geändert.",
  "correction.vote_rate_limited":
    "Du hast in kurzer Zeit sehr viele Stimmen abgegeben. Versuche es in einer Stunde noch einmal.",
  "correction.no_value":
    "Diese Meldung enthält keinen Vorschlag und kann nicht übernommen werden. Lehne sie mit einer Begründung ab oder lass sie offen.",
} as const;

// The CSV import (US-BES-18, FR-BES-26): whole-file refusals (nothing is written) and the reasons a row is faulty. A row
// reason names its column and, where the cell is short enough to quote, the cell: `{value}` is filled by the page from the
// `value` of the reason (issue 1948). Each text is a fact, then what to do: the first sentence alone is the fact.
export const IMPORT_ERROR_TEXTS = {
  "import.file_unreadable":
    "Die Datei lässt sich nicht als Tabelle lesen. Speichere sie als CSV in UTF-8 mit Komma oder Semikolon als Trennzeichen; jede Zeile darf nicht mehr Felder haben als die Kopfzeile. Es wurde nichts gespeichert.",
  "import.no_species_column":
    "In der Kopfzeile fehlt die Spalte „Art“ (oder „species name“). Ergänze sie und lade die Datei erneut. Es wurde nichts gespeichert.",
  "import.too_large":
    "Die Datei ist zu groß. Ein Import umfasst höchstens 500 Pflanzen und 1 MB; teile die Datei auf und versuche es erneut. Es wurde nichts gespeichert.",
  "import.column_repeated":
    "Eine Spalte steht zweimal in der Kopfzeile. Lass nur eine stehen und lade die Datei erneut. Es wurde nichts gespeichert.",
  "import.species_missing": "Die Spalte „Art“ ist leer. Trage die Art in der Datei ein.",
  "import.species_not_found":
    "Art „{value}“ steht nicht im Katalog. Berichtige den Namen in der Datei.",
  "import.species_candidates":
    "Art „{value}“ ist nicht eindeutig. Wähle eine der Arten oder schreibe den Namen in der Datei genauer.",
  "import.date_invalid":
    "Fangdatum „{value}“ ist kein gültiges Datum. Schreibe es in der Datei als TT.MM.JJJJ, ab 1900.",
  "import.date_in_future":
    "Fangdatum „{value}“ liegt in der Zukunft. Trage in der Datei heute oder ein früheres Datum ein.",
  "import.marker_too_long": "Kennzeichen „{value}“ ist zu lang. Kürze es auf höchstens 40 Zeichen.",
  "import.location_too_long":
    "Standort „{value}“ ist zu lang. Kürze den Namen in der Datei auf höchstens 60 Zeichen.",
  "import.location_symbols_only":
    "Standort „{value}“ hat keinen Buchstaben und keine Ziffer. Berichtige den Namen in der Datei.",
  "import.notes_too_long":
    "Die Notizen sind zu lang. Kürze sie in der Datei auf höchstens 2.000 Zeichen.",
  "import.duplicate_row":
    "Art und Kennzeichen stehen schon weiter oben in der Datei. Gib einer zweiten Pflanze ein anderes Kennzeichen.",
} as const;
