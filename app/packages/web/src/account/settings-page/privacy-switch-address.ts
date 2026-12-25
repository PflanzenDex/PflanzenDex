/**
 * The page of "Einstellungen" that holds the switch "Alles privat": a link to that switch goes here, not to the list
 * (F-0373, issue 2960). A plain literal, so it stays out of the first load (DS-08); the settings test holds it against the
 * address of that page.
 */
export const PRIVACY_SWITCH_ADDRESS = "/account/settings/privacy";
