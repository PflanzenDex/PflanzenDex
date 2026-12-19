// The fixtures of the route `/equipment/needs` and `/equipment/recommendations` for the "Bedarf" sheet checks (US-QS-32).

/** Four needs with the texts the app shows: the step and the cause, so a row is two lines at 200 % text and the list is longer than its layer. */
export const NEEDS = [
  {
    id: "supply:soil",
    kind: "supply_low",
    title: "Aroid-Mix nachkaufen",
    cause: "wird knapp",
    reason: "„Aroid-Mix“ wird knapp.",
    source: "Vorrat unter Geräte",
    nextAction: "Kaufe Nachschub und stelle den Vorrat danach wieder auf „Vorhanden“.",
    target: { kind: "device", id: "soil" },
  },
  {
    id: "replace:lamp-7",
    kind: "no_replacement",
    title: "Stecklingslampe 15 W ersetzen",
    cause: "defekt",
    reason: "„Stecklingslampe 15 W“ ist defekt und kein anderes aktives Gerät übernimmt.",
    source: "Zustand unter Geräte",
    nextAction: "Repariere das Gerät, erfasse ein Ersatzgerät oder wünsche dir eines.",
    target: { kind: "device", id: "lamp-7" },
  },
  {
    id: "zone:zone-3",
    kind: "zone_without_lamp",
    title: "Lampe für Zone 3 erfassen",
    cause: "14 Pflanzen und 6 Wünsche ohne aktive Lampe",
    reason: "Die Lichtzone Zone 3 hat 14 Pflanzen und 6 Wünsche, aber keine aktive Lampe.",
    source: "Pflanzen je Lichtzone und Wunschliste",
    nextAction: "Ordne dieser Zone eine aktive Lampe zu oder erfasse eine neue Lampe.",
    target: { kind: "zone", zoneId: "zone-3" },
  },
  {
    id: "supply:water",
    kind: "supply_low",
    title: "Dünger flüssig nachkaufen",
    cause: "ist leer",
    reason: "„Dünger flüssig“ ist leer.",
    source: "Vorrat unter Geräte",
    nextAction: "Kaufe Nachschub und stelle den Vorrat danach wieder auf „Vorhanden“.",
    target: { kind: "device", id: "water" },
  },
];

/** Two recommendations: the section "Empfehlungen zu deinem Bedarf" exists only with at least one (F-0154), so the check needs them. */
export const RECOMMENDATIONS = [
  {
    needId: "supply:soil",
    productId: "soil-1",
    name: "Aroid-Substrat Premium",
    manufacturer: "Erdewerk",
    reason: "„Aroid-Mix“ wird knapp.",
    label: "Empfehlung",
    source: "https://example.org/aroid",
    retrievedOn: "2026-10-01",
    price: null,
    nextAction: "Vergleiche das Substrat und kaufe, wo du willst.",
  },
  {
    needId: "zone:zone-3",
    productId: "lamp-1",
    name: "Vollspektrum-Lampe 30 W",
    manufacturer: "Lichtwerk",
    reason: "Die Lichtzone Zone 3 hat 14 Pflanzen und 6 Wünsche, aber keine aktive Lampe.",
    label: "Empfehlung",
    source: "https://example.org/lampe",
    retrievedOn: "2026-10-01",
    price: null,
    nextAction: "Vergleiche die Lampe und kaufe, wo du willst.",
  },
];
