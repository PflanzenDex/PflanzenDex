/**
 * "Einstellungen" with the layer open that holds the switch "Alles privat": a link to that switch goes here, not to the page
 * (F-0373, issue 2960). A plain literal, so it stays out of the first load (DS-08); the settings test holds it against the
 * settings path and `SETTINGS_LAYER.privacy`.
 */
export const PRIVACY_SWITCH_ADDRESS = "/account/settings?sheet=privacy";
