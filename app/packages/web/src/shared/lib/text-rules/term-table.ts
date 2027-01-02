/**
 * The term table of the German UI (US-QS-24): one UI word per concept. `retired` are the words that no longer
 * appear in a UI text; `retired-words.test.ts` fails when one does. The table with the reasons is in
 * `docs/specs/product/14-cross-cutting.md` (US-QS-24).
 */
export const RETIRED_WORDS: ReadonlyArray<{ concept: string; use: string; pattern: RegExp }> = [
  { concept: "Collection", use: "Sammlung", pattern: /\b(?:Bestand|Bestands)\b/ },
  {
    concept: "Specimen",
    use: "Pflanze",
    pattern: /\b(?:Exemplaren|Exemplare|Exemplars|Exemplar)\b/,
  },
  { concept: "Wishlist", use: "Wunschliste", pattern: /\bWunschzettel\b|\bWunsch-Liste\b/ },
  { concept: "Equipment area", use: "Geräte", pattern: /\bEquipment\b|\bAusrüstung\b/ },
  { concept: "AI connection", use: "Anbindung (MCP)", pattern: /\bConnector\b/ },
  { concept: "Species profile", use: "Artprofil", pattern: /\bArtenprofil\b/ },
  // Capitalised only: the lower-case verb stays in storage prose ("speichern wir", "nichts gespeichert").
  {
    concept: "Confirming action",
    use: "Sichern",
    pattern: /\b(?:Speichern|Speichert|Gespeichert)\b/,
  },
  { concept: "Light zone", use: "Zone <n> (Zone 1 · Stecklingslicht)", pattern: /\bLampe [1-9]\b/ },
  { concept: "Counter-offer", use: "Gegenangebot", pattern: /\b(?:Gegengabe|Gegengaben)\b/ },
];

/**
 * Files that may keep a retired word, each with the reason. Add a row only for a quoted prototype or legal text
 * or for a file another open PR is changing; never to turn the test green.
 */
export const EXCEPTIONS: ReadonlyArray<{ file: RegExp; reason: string }> = [
  {
    file: /(^|\/)lib\/text-rules\//,
    reason: "the term table and its test name the retired words on purpose",
  },
];

/**
 * News lines that may keep a retired word because they announce its new name, each with the reason (issue 1814).
 * `line` is the whole text of the title or the line. The released versions need no row: they are history.
 */
export const RENAME_LINES: ReadonlyArray<{ line: string; reason: string }> = [];

/** Three dots in a text where the ellipsis character belongs (US-QS-24); a spread `...x` is code and not matched. */
export const THREE_DOTS = /[\p{L}\d] ?\.\.\.(?![\p{L}\d.{([$_,)\]}])/u;
