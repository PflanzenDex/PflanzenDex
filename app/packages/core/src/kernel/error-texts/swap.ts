// German texts of the swap errors (US-SOZ-10): the answer of a request, its visibility and the request itself. Kept apart
// from `error.ts`, which stays under the file size limit.

export const SWAP_ERROR_TEXTS = {
  "swap.not_found": "Diese Anfrage gibt es nicht. Lade die Liste neu.",
  "swap.not_allowed":
    "Diese Antwort ist hier nicht möglich. Die Anfrage kann nur die andere Seite so beantworten.",
  "swap.wrong_state":
    "Die Anfrage ist schon beantwortet und kann so nicht mehr geändert werden. Lade die Liste neu.",
  "swap.not_visible_yet":
    "Diese Anfrage ist noch nicht bei dir angekommen. Lade die Liste in einem Moment neu und antworte dann; es wurde nichts geändert.",
  "swap.friendship_ended":
    "Ihr seid nicht mehr befreundet. Die Anfrage wurde abgebrochen; es wurde nichts übergeben.",
  "swap.own_offer": "Das ist dein eigenes Angebot. Du kannst es nicht selbst anfragen.",
  "swap.undo_window_closed":
    "Diese Anfrage ist schon bei deinem Freund angekommen und lässt sich nicht mehr zurücknehmen. Es wurde nichts geändert.",
  "swap.already_requested":
    "Du hast dieses Angebot schon angefragt. Warte auf die Antwort; es wurde nichts doppelt gesendet.",
  "swap.counter_closed":
    "Die Anfrage ist nicht mehr offen, ihr Gegenangebot lässt sich nicht mehr ändern. Lade die Liste neu; es wurde nichts geändert.",
  "swap.counter_not_allowed":
    "Zu einem Geschenk gibt es kein Gegenangebot. Frage ohne Gegenangebot an; es wurde nichts gesendet.",
  "swap.counter_not_shared":
    "Dein Gegenangebot muss für Freunde freigegeben sein. Gib die Pflanze frei oder wähle eine andere; es wurde nichts gesendet.",
} as const;
