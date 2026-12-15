// German texts of the account errors (invitations US-ACC-01 and US-ACC-05, monthly operator cost), kept apart so `error.ts` stays under the file size limit.

export const ACCOUNT_ERROR_TEXTS = {
  "invitation.invalid":
    "Dieser Einladungscode ist ungültig, abgelaufen oder schon benutzt. Prüfe die Eingabe oder bitte um einen neuen Code.",
  "invitation.not_found": "Diesen Einladungscode gibt es nicht. Lade die Liste neu.",
  "invitation.not_open":
    "Dieser Einladungscode ist schon eingelöst, abgelaufen oder zurückgezogen. Nur ein offener Code lässt sich zurückziehen.",
  "invitation.not_withdrawn":
    "Dieser Einladungscode ist nicht zurückgezogen. Es gibt nichts rückgängig zu machen.",
  "invitation.undo_expired":
    "Die Zeit zum Rückgängigmachen ist vorbei. Der Code bleibt zurückgezogen; erstelle bei Bedarf einen neuen Code.",
  "invitation.required":
    "Die Registrierung ist im Moment nur mit Einladungscode möglich. Gib den Code ein, den du bekommen hast.",
  "operator_cost.not_set": "Es ist noch kein Betrag eingetragen, also gibt es nichts zu entfernen.",
  "operator_cost.month_in_future":
    "Dieser Monat liegt in der Zukunft. Trage die Kosten eines Monats ein, der schon begonnen hat.",
} as const;
