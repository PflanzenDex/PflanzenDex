/**
 * The source note of the curated start list (US-POK-02): names and family are taxonomic facts entered by the operator. It
 * is a record for the operator, so the species page never prints it (Q-94, issue 1985). The text is German because it
 * stands in the stored rows (US-QS-24).
 */
export const START_LIST_SOURCE =
  "Kuratierter Startkatalog (Betreiber): Namen und Familie sind taxonomische Fakten, vom Betreiber eingetragen; Schwierigkeit und Lichtbedarf unbekannt, bis eine Quelle genannt wird";

/**
 * The note a versioned catalog seed writes as the source of the entries it creates (US-BES-12): the seed's file name, a
 * record for the operator like `START_LIST_SOURCE`. The real sources of these entries stand per field.
 */
export const catalogSeedSource = (seedFile: string): string => `catalog seed ${seedFile}`;

const CATALOG_SEED_NOTE = /^catalog seed [VC]\d{3}__[a-z0-9-]+\.json$/u;

/** Whether a stored species source is a note the system wrote for the operator, which no page prints (Q-94). */
export const isOperatorSourceNote = (source: string): boolean =>
  source === START_LIST_SOURCE || CATALOG_SEED_NOTE.test(source);
