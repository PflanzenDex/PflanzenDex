// German texts of the swap errors (US-SOZ-10): the answer of a request, its visibility and the request itself. Kept apart
// from `error.ts`, which stays under the file size limit.

export const SWAP_ERROR_TEXTS = {
  "swap.not_found": "Diese Anfrage gibt es nicht. Sieh in der Tauschbörse unter „Anfragen“ nach.",
  "swap.not_allowed":
    "Diese Antwort ist hier nicht möglich. Die Anfrage kann nur die andere Seite so beantworten.",
  "swap.wrong_state":
    "Die Anfrage ist schon beantwortet und kann so nicht mehr geändert werden. Lade die Seite neu.",
  "swap.not_visible_yet":
    "Diese Anfrage ist noch nicht bei dir angekommen. Lade die Seite in einem Moment neu und antworte dann; es wurde nichts geändert.",
  "swap.friendship_ended":
    "Ihr seid nicht mehr befreundet. Die Anfrage wurde abgebrochen; es wurde nichts übergeben.",
  "swap.recipient_marker_needed":
    "Die Übergabe geht noch nicht: Bei der anderen Person fehlt ein Kennzeichen. Bitte sie, ihre Pflanzen dieser Art zu kennzeichnen. Geht es dann noch nicht, brich die Vereinbarung ab, damit sie neu anfragen kann.",
  "swap.own_offer": "Das ist dein eigenes Angebot. Du kannst es nicht selbst anfragen.",
  "swap.undo_window_closed":
    "Diese Anfrage ist schon bei deinem Freund angekommen und lässt sich nicht mehr zurücknehmen. Es wurde nichts geändert.",
  "swap.already_requested":
    "Du hast dieses Angebot schon angefragt. Warte auf die Antwort; es wurde nichts doppelt gesendet.",
  "swap.counter_closed":
    "Diese Anfrage ist nicht mehr offen. Lade die Seite neu; es wurde nichts geändert.",
  "swap.counter_not_allowed":
    "Zu einem Geschenk gibt es kein Gegenangebot. Frage ohne Gegenangebot an; es wurde nichts gesendet.",
  "swap.counter_not_shared":
    "Dein Gegenangebot muss für Freunde freigegeben sein. Gib die Pflanze frei oder wähle eine andere; es wurde nichts gesendet.",
} as const;
