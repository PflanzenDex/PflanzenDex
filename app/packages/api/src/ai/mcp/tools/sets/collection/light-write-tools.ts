// Write tools of the locations and light zones (US-KI-15, US-LIC-05): each one runs the operation of the app's form through
// its route (KI-R10). Only the descriptions are written here; the input schema comes from the operation's check
// (`writeTool`). Deleting a location or a light zone is no tool here (class `confirm`, US-KI-16).
import {
  lightDefaultSchema,
  lightZoneCreateSchema,
  lightZoneUpdateSchema,
  locationSetUpSchema,
  locationUpdateSchema,
} from "@pflanzendex/core";
import type { McpTool } from "../../schema";
import { REF, ZONE_ORDER, ZONE_REF } from "./collection-tools";
import { writeTool } from "./write-tool";

const tool = writeTool("every changed location or light zone");
const KEEPS = " An omitted field keeps its value.";
const RENUMBERS =
  " Behind zone 1 the place of a zone follows its lux ceiling, so other zones can get a new number: the answer lists them.";
/** The first zone stays the cutting light by its own rule (US-LIC-05, Q-123), and no tool can move it. */
const FIRST =
  " In an account without light zones the first one created becomes zone 1, the cutting light, whatever its lux ceiling, " +
  "and stays there: call apply_default_light_zones first, or create the cutting light first.";
const LOCATION_FIELDS = {
  name: "Name of the location, unique in the account, e.g. 'Regal 2'.",
  kind: "indoor or outdoor.",
  lightZone: `${ZONE_REF} null means no light zone.`,
};
const ZONE_FIELDS = {
  name: "Name of the light zone, unique in the account, e.g. 'Südfenster'.",
  luxCeiling: "The most light a plant gets here, in lux (integer), e.g. 15000.",
  ppfd: "PPFD of the lamp in µmol/m²/s (integer); null when unknown (never guess).",
  daylight: "True when daylight is enough here, so the zone needs no lamp.",
};

export const LIGHT_WRITE_TOOLS: readonly McpTool[] = [
  tool("create_location", {
    title: "Add a location",
    description:
      "Creates a location (a named place where plants stand) like the form of the app. Give it a light zone when it is " +
      `known: without one the light of its plants stays unknown. ${ZONE_ORDER}`,
    check: locationSetUpSchema,
    fields: LOCATION_FIELDS,
  }),
  tool("update_location", {
    title: "Change a location",
    description:
      `Renames a location or changes its light zone or kind; its plants stay there.${KEEPS} A new light zone applies to ` +
      `every plant of the location without an own one. ${ZONE_ORDER}`,
    check: locationUpdateSchema,
    fields: { ...LOCATION_FIELDS, location: REF("location to change", "Regal 2") },
  }),
  tool("create_light_zone", {
    title: "Add a light zone",
    description: `Creates a light zone like the form of the app. ${ZONE_ORDER}${FIRST}${RENUMBERS}`,
    check: lightZoneCreateSchema,
    fields: ZONE_FIELDS,
  }),
  tool("update_light_zone", {
    title: "Change a light zone",
    description:
      `Changes the name, lux ceiling, PPFD or daylight mark of a light zone; its plants and locations stay in it.${KEEPS} ` +
      `${ZONE_ORDER} Zone 1 keeps its place also with another lux ceiling.${RENUMBERS}`,
    check: lightZoneUpdateSchema,
    fields: { ...ZONE_FIELDS, lightZone: REF("light zone to change; its number works too", "3") },
  }),
  tool("apply_default_light_zones", {
    title: "Create the default light zones",
    description:
      "Creates the four default light zones of the app, only for an account without light zones " +
      `(light_zone.not_empty). ${ZONE_ORDER}`,
    check: lightDefaultSchema,
    fields: {},
  }),
  tool("apply_default_locations", {
    title: "Create the default location",
    description:
      "Creates the default location 'Zuhause', only for an account without locations (location.not_empty). It gets light " +
      "zone 2, so create the light zones first; without them it has none.",
    check: lightDefaultSchema,
    fields: {},
  }),
];
